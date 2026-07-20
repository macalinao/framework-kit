# Version 1 (v1) transaction support — scope

Status: **experimental foundation**. Tracks what it takes to support Solana v1 transactions in
`@solana/client` on top of the Kit v7 upgrade.

## What a v1 transaction is

v1 is a transaction format where compute-budget settings live natively on the message instead of as
separate Compute Budget program instructions:

```ts
type V1TransactionMessage = BaseTransactionMessage<1, InstructionWithoutLookupTables> & {
  config?: {
    computeUnitLimit?: number;
    priorityFeeLamports?: bigint;   // total priority fee — NOT a per-CU price
    heapSize?: number;
    loadedAccountsDataSizeLimit?: number;
  };
};
```

Two properties matter for us:

1. Compute budget is a message field, not instructions.
2. v1 messages use `InstructionWithoutLookupTables` — **address lookup tables are not supported**.

## The Kit v7 gating (why this is "experimental")

v1 is **fully functional at runtime** in Kit v7 (`MAX_SUPPORTED_TRANSACTION_VERSION === 1`; v1
messages compile and encode to the wire — leading byte `0x81`). But Kit v7 deliberately gates v1 out
of its **public type surface**:

| Capability | Public in Kit v7? |
| --- | --- |
| `createTransactionMessage({ version: 1 })` | ❌ typed `Exclude<TransactionVersion, 1>` (works at runtime) |
| `setTransactionMessageConfig` / `V1TransactionConfig` | ❌ not re-exported from `@solana/kit` |
| `setTransactionMessageComputeUnitLimit` / `…PriorityFeeLamports` / `…HeapSize` / `…LoadedAccountsDataSizeLimit` | ✅ public and v1-aware (write into `config`) |
| `TransactionMessage` union (includes the v1 member) | ✅ exported |
| `compileTransactionMessage`, wire encoders, signers | ✅ handle v1 |

So the **only** thing missing from the public API is a typed way to construct an empty v1 message.
That requires exactly one isolated assertion (see `createV1TransactionMessage` in
`src/features/transactionsV1.ts`); everything else uses public, typed, v1-aware APIs.

Because we depend on this gating not changing shape, treat v1 support as experimental until Kit
exposes v1 officially (the `8.0.0-canary` line is where the public API is expected to land).

## What this PR sets up

`src/features/transactionsV1.ts` — a working, tested foundation:

- `createV1TransactionMessage()` — the single, documented cast.
- `setV1TransactionConfig(config, message)` — compute budget via public v1-aware setters.
- `buildV1TransactionMessage({ feePayer, lifetime, instructions, config })` — assembles a signable
  v1 message and rejects lookup-table instructions.
- Types: `V1TransactionMessage`, `V1TransactionConfig`, `V1BlockhashLifetime`, `BuildV1TransactionMessageInput`.

Tests in `transactionsV1.test.ts` cover construction, config-in-message, wire encoding, and the
no-ALT guard.

## Follow-up phases (not in this PR)

1. **Wire `version: 1` into `createTransactionHelper.prepare`** — accept `version: 1` explicitly
   (never via `'auto'`, which resolves to `0`/`legacy`), and route compute budget through the v1
   config instead of `getSetComputeUnitLimit`/`Price` prefix instructions. This is the main behavior
   fork, since today's `prepare` builds one instruction sequence and packs it.
2. **Priority-fee model** — decide how `computeUnitPrice` (per-CU microLamports) maps to v1's total
   `priorityFeeLamports`, or expose `priorityFeeLamports` directly for v1 requests.
3. **Feature helpers** — extend `sol` / `spl` / `stake` / `wsol` `transactionVersion` inputs to accept
   `1` once (1) lands, including the no-ALT constraint in their types.
4. **Planner/packer** — account for the `config` byte cost in size estimation when packing multiple
   v1 messages.
5. Revisit once Kit publishes the official v1 API and drop the internal assertion.
