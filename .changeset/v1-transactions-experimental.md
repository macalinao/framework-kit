---
"@solana/client": minor
---

Add **experimental** support for version 1 (v1) transactions. Kit v7 supports v1 at runtime
(`MAX_SUPPORTED_TRANSACTION_VERSION === 1`) but gates it out of its public types, so this ships an
opt-in foundation — `createV1TransactionMessage`, `setV1TransactionConfig`, and
`buildV1TransactionMessage` — that builds a signable v1 message with native compute-budget config and
rejects address-lookup-table instructions. Treat as experimental until Kit exposes v1 officially. See
`packages/client/V1-TRANSACTIONS.md`.
