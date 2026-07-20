import {
	compileTransactionMessage,
	generateKeyPairSigner,
	getCompiledTransactionMessageEncoder,
	getTransactionMessageComputeUnitLimit,
	getTransactionMessagePriorityFeeLamports,
	type Instruction,
} from '@solana/kit';
import { describe, expect, it } from 'vitest';
import { buildV1TransactionMessage, createV1TransactionMessage, setV1TransactionConfig } from './transactionsV1';

const MEMO_PROGRAM_ADDRESS = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const LIFETIME = { blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 100n } as const;

function memoInstruction(): Instruction {
	return { programAddress: MEMO_PROGRAM_ADDRESS, accounts: [], data: new Uint8Array([1, 2, 3]) } as Instruction;
}

describe('v1 transactions', () => {
	it('creates an empty version 1 message', () => {
		const message = createV1TransactionMessage();
		expect(message.version).toBe(1);
		expect(message.instructions).toEqual([]);
	});

	it('writes compute budget into the native config rather than instructions', () => {
		const message = setV1TransactionConfig(
			{ computeUnitLimit: 300_000, priorityFeeLamports: 50_000n },
			createV1TransactionMessage(),
		);
		expect(getTransactionMessageComputeUnitLimit(message)).toBe(300_000);
		expect(getTransactionMessagePriorityFeeLamports(message)).toBe(50_000n);
		// No Compute Budget instructions are appended for v1.
		expect(message.instructions).toHaveLength(0);
	});

	it('builds and encodes a signable v1 message to the wire (version prefix 0x81)', async () => {
		const signer = await generateKeyPairSigner();
		const message = buildV1TransactionMessage({
			feePayer: signer,
			lifetime: LIFETIME,
			instructions: [memoInstruction()],
			config: { computeUnitLimit: 200_000, priorityFeeLamports: 10_000n },
		});
		const compiled = compileTransactionMessage(message);
		expect(compiled.version).toBe(1);
		const wire = getCompiledTransactionMessageEncoder().encode(compiled);
		// A versioned message sets the high bit of the leading byte: 0x80 | 1 === 0x81.
		expect(wire[0]).toBe(0x81);
	});

	it('rejects instructions that reference address lookup tables', () => {
		const withLookup = {
			programAddress: MEMO_PROGRAM_ADDRESS,
			accounts: [],
			data: new Uint8Array(),
			addressTableLookups: [{ lookupTableAddress: '11111111111111111111111111111111', readableIndices: [0] }],
		} as unknown as Instruction;
		expect(() =>
			buildV1TransactionMessage({
				feePayer: '11111111111111111111111111111111' as never,
				lifetime: LIFETIME,
				instructions: [withLookup],
			}),
		).toThrow(/do not support address lookup tables/);
	});
});
