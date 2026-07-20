/**
 * Experimental support for **version 1 (v1) transactions**.
 *
 * Kit v7 ships the v1 transaction format at runtime — `MAX_SUPPORTED_TRANSACTION_VERSION` is `1`,
 * and v1 messages compile and encode to the wire — but it deliberately **gates v1 out of its
 * public type surface**:
 *
 * - `createTransactionMessage` is typed `<TVersion extends Exclude<TransactionVersion, 1>>`, so
 *   `createTransactionMessage({ version: 1 })` is a type error even though it works at runtime.
 * - The low-level v1 config module (`setTransactionMessageConfig`, `V1TransactionConfig`) is not
 *   re-exported from `@solana/kit`.
 *
 * The per-field setters that write into a v1 message's native `config` (`computeUnitLimit`,
 * `priorityFeeLamports`, `heapSize`, `loadedAccountsDataSizeLimit`) **are** public and v1-aware, so
 * the only thing this module needs that kit does not publicly type is the initial construction of an
 * (empty) v1 message. That is done via a single, isolated, documented assertion in
 * {@link createV1TransactionMessage}.
 *
 * Because this rides on kit internals that are not yet part of kit's public API, treat everything in
 * this module as **experimental** until kit exposes v1 transactions officially (expected in a future
 * major). See `V1-TRANSACTIONS.md` for the full scope.
 */
import type { Address, Blockhash, Instruction, TransactionMessage, TransactionSigner } from '@solana/kit';
import {
	appendTransactionMessageInstruction,
	createTransactionMessage,
	pipe,
	setTransactionMessageComputeUnitLimit,
	setTransactionMessageFeePayer,
	setTransactionMessageFeePayerSigner,
	setTransactionMessageHeapSize,
	setTransactionMessageLifetimeUsingBlockhash,
	setTransactionMessageLoadedAccountsDataSizeLimit,
	setTransactionMessagePriorityFeeLamports,
} from '@solana/kit';

/** A kit transaction message pinned to version `1`. */
export type V1TransactionMessage = Extract<TransactionMessage, { version: 1 }>;

/** Blockhash lifetime accepted by {@link buildV1TransactionMessage}. */
export type V1BlockhashLifetime = Readonly<{
	blockhash: Blockhash;
	lastValidBlockHeight: bigint;
}>;

/**
 * Native v1 transaction configuration.
 *
 * Unlike legacy/v0 transactions — where compute-budget settings are separate Compute Budget program
 * instructions — v1 transactions carry these values in the message itself. Note that v1 uses a total
 * `priorityFeeLamports` rather than a per-compute-unit price.
 */
export type V1TransactionConfig = Readonly<{
	/** Maximum compute units the transaction may consume (max 1,400,000). */
	computeUnitLimit?: number;
	/** Total priority fee in lamports paid for prioritization. */
	priorityFeeLamports?: bigint;
	/** Requested heap frame size, in bytes. */
	heapSize?: number;
	/** Maximum size, in bytes, for loaded account data. */
	loadedAccountsDataSizeLimit?: number;
}>;

/**
 * Creates an empty v1 transaction message.
 *
 * This is the one place that reaches past kit v7's public typing: `createTransactionMessage` supports
 * `{ version: 1 }` at runtime (it simply returns `{ instructions: [], version }`) but its type
 * signature excludes `1`. The assertion is isolated here so the rest of the module stays fully typed.
 */
export function createV1TransactionMessage(): V1TransactionMessage {
	const create = createTransactionMessage as unknown as (config: { version: 1 }) => V1TransactionMessage;
	return create({ version: 1 });
}

/** Applies {@link V1TransactionConfig} values to a v1 message using kit's public, v1-aware setters. */
export function setV1TransactionConfig<TMessage extends V1TransactionMessage>(
	config: V1TransactionConfig,
	message: TMessage,
): TMessage {
	let next = message;
	if (config.computeUnitLimit !== undefined) {
		next = setTransactionMessageComputeUnitLimit(config.computeUnitLimit, next) as TMessage;
	}
	if (config.priorityFeeLamports !== undefined) {
		next = setTransactionMessagePriorityFeeLamports(config.priorityFeeLamports, next) as TMessage;
	}
	if (config.heapSize !== undefined) {
		next = setTransactionMessageHeapSize(config.heapSize, next) as TMessage;
	}
	if (config.loadedAccountsDataSizeLimit !== undefined) {
		next = setTransactionMessageLoadedAccountsDataSizeLimit(config.loadedAccountsDataSizeLimit, next) as TMessage;
	}
	return next;
}

/**
 * v1 transaction messages cannot reference address lookup tables. Throws if any instruction carries
 * lookup-table metadata so callers get a clear error instead of an invalid transaction.
 */
function assertNoAddressLookups(instructions: readonly Instruction[]): void {
	for (const instruction of instructions) {
		if (
			('addressTableLookup' in instruction && instruction.addressTableLookup != null) ||
			('addressTableLookups' in instruction &&
				Array.isArray((instruction as { addressTableLookups?: unknown[] }).addressTableLookups) &&
				(instruction as { addressTableLookups: unknown[] }).addressTableLookups.length > 0)
		) {
			throw new Error('Version 1 transactions do not support address lookup tables.');
		}
	}
}

/** Inputs for {@link buildV1TransactionMessage}. */
export type BuildV1TransactionMessageInput = Readonly<{
	/** Fee payer. Provide a {@link TransactionSigner} to attach the signer, or an {@link Address}. */
	feePayer: Address | TransactionSigner;
	/** Blockhash lifetime for the transaction. */
	lifetime: V1BlockhashLifetime;
	/** Instructions to include. Must not reference address lookup tables. */
	instructions: readonly Instruction[];
	/** Optional native compute-budget configuration. */
	config?: V1TransactionConfig;
}>;

/**
 * Builds a signable v1 transaction message from the supplied fee payer, lifetime, instructions, and
 * optional native config. Compute-budget settings are written into the message's `config` rather than
 * appended as Compute Budget instructions.
 */
export function buildV1TransactionMessage(input: BuildV1TransactionMessageInput): V1TransactionMessage {
	assertNoAddressLookups(input.instructions);
	const isSigner = typeof input.feePayer === 'object' && 'address' in input.feePayer;
	let message = pipe(
		createV1TransactionMessage(),
		(m) =>
			isSigner
				? setTransactionMessageFeePayerSigner(input.feePayer as TransactionSigner, m)
				: setTransactionMessageFeePayer(input.feePayer as Address, m),
		(m) => setTransactionMessageLifetimeUsingBlockhash(input.lifetime, m),
	) as V1TransactionMessage;
	for (const instruction of input.instructions) {
		message = appendTransactionMessageInstruction(instruction, message) as V1TransactionMessage;
	}
	if (input.config) {
		message = setV1TransactionConfig(input.config, message);
	}
	return message;
}
