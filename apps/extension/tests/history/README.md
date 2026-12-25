# Transaction history tests

These tests mirror `src/chrome/history/`:

- `architecture.test.ts` protects compatibility-facade identities, one-way
  dependencies, root clutter, and per-module audit budgets.
- `repository.test.ts` protects the released `txHistory` key and shape,
  newest-first 50-entry cap, serialized updates, notes on legacy and batch rows, notifications, stale-entry
  policy, case-insensitive per-account cleanup, and compact grouped Send
  icons from stored hints or older receipts.
- `assetExtraction.test.ts` protects fungible Transfer-log filtering, numeric
  coercion, the narrow ERC-5792 receipt projection, and backfill eligibility.
- `sendRecipient.test.ts` covers native/token/sponsored payee capture for all
  four signers, history compaction, conservative legacy backfill, success-only
  comparison references, excluded logs/approvals/impersonators, and deletion.

RPC retry timing and upstream token metadata are intentionally kept behind the
domain boundaries; tests here focus on deterministic policy and persistence.

Off-chain signature history coverage lives in `../signatureHistory/`, mirroring
its own source domain. Both use the shared additive IndexedDB schema.
