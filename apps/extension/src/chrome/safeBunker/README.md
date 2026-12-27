# Safe Bunker

A standard Safe 1.4.1 with pinned Safe4337Module v0.3.0 per ordinary mnemonic group and chain. Fully hardened,
domain-separated owner derivation uses the chain ID; Safe addresses differ
between chains and remain stable across rotations. No custom deployment contract.

All commands, source access, review/signing, retries and recovery require a live
master session. Agent passwords cannot execute Bunker operations. `sources.ts`
reads the original phrase through the existing mnemonic capability. No separate
phrase, xpriv, branch key or wrapped Bunker signing capability is persisted.
Password and biometric master sessions use the normal mnemonic vault.

Audit order:

1. `access`, `sources`, `chainIdentity`, `chainOwnerDerivation`, `deploymentIdentity`:
   authority, exact derivation, scoped keys, deterministic standard-factory identity.
2. `record`, `repository`, `drafts`, `crypto`, `integrity`: public source/chain
   bindings and authenticated journal lifecycle, no duplicate phrase encryption.
3. `types`, `stateCodec`, `stateRepository`: revision-bound encrypted operation
   journal; no signatures/exact envelopes in public projections.
4. `network`, `deployments.json`, `deployment`, `deploymentPublication`, `live`:
   per-chain code/chain pins, deterministic setup, canonical receipts/authority,
   pending-account Activity and Safe/payer history publication.
5. `discovery`: read-only confirmed probes and bounded local owner search;
   explicit Add existing rechecks ownership, preserves exposure, requires no tx.
6. `ingress`, `inbox`, `authorization`, `barrier`, `cancellation`: unsigned intake,
   pinned account/chain/origin/topic, reset and revocation gates.
7. `transaction`, `operations`, `preflight`, `payer`, `broadcast`: CALL-only
   execution with final rotation, durable-before-RPC signatures, exact gas-capped
   simulation and final authority gate after local/hardware payer approval.
8. `reconciliation`, `recovery`, `publication`, `management`, `view`: canonical
   confirmation/reorg proof, same-byte retries, exposure-aware recovery,
   result delivery and guarded removal. `accounts/seedRemoval.ts` owns shared
   last-account phrase cleanup and deletion of Bunker bindings/journals.

`revertWarning` owns the public account-ID warning projection. Canonical failed
operations settle without blocking new requests; the unchanged owner may rotate
to its same unsigned successor. Journal writes and authenticated index repair
update warnings atomically; the Home banner and shared badge consume hints only.

Storage: `safeBunkerBindingsV2` public headers, `safeBunkerJournalsV2` encrypted
state, existing unsigned inbox/notification keys. Source and backup belong to
normal mnemonic groups, including zero-EOA groups. No alpha compatibility reader.
See `_docs/SAFE_BUNKER_DERIVATION.md`, `_docs/STORAGE.md` and `_docs/SAFE_BUNKER_IMPLEMENTATION.md`.

Only chains with verified frozen canonical EVM infrastructure work; unsupported
profiles fail closed. Bunkers are bound to one chain, never direct signers or gas
payers for other accounts. Self-payment uses EntryPoint/Pimlico; local
PK/seed/Ledger/Trezor/Keycard Shell accounts can alternatively pay outer native gas. Provider signatures,
delegation, permissions, sponsored/force-included execution and Shield remain
unsupported. External Safe tooling can bypass rotation; this is client policy,
not an onchain restriction or post-quantum guarantee.

Bunker payer eligibility uses the shared `safe/accountTypePolicy.ts` executor
policy with the restrictions in `payerPolicy.ts`. Ledger, Trezor and Keycard Shell sign exact reviewed envelopes before the same final
locked authority check and durable save. Trezor uses a fresh SDK operation ID.

Self-payment owners: feeGas (bounded gas preparation and signed checks),
userOperation (canonical encoding/signing projection),
feePayment (shared provider adaptation), feeExecution (master-only durable
submission), feeSubmission (single-attempt acknowledgement and redacted diagnostics), feeSettlement (verified per-operation receipts), feeExpiry (confirmed expiry of
unexecuted signed SafeOps, including submitted hashes, and canonical proof anchoring) and modulePolicy
(required exact module/fallback configuration across the lifecycle). See
_docs/SAFE_BUNKER_4337.md.

`recoveryAnchor` is the explicit master-only orphaned-anchor recovery boundary;
it verifies a new confirmed proof, preserves/reopens signature exposure and
requires a recovery rotation. Normal live reads remain fail-closed.
`journalCapacity` owns byte/count compaction and pre-signature envelope/recovery
headroom. It retains live signatures, unpublished results, current-owner expiry
evidence, the latest receipt and revert warning. Storage shapes are unchanged.

`reconciliationPage` owns fair, bounded receipt scheduling. Its optional encrypted
cursor is checkpointed before each RPC attempt and excluded from review/view
authority. `callValidation` owns the common unsigned/journal CALL limits. Inbox
rejections are marked durably before normal result publication, retried during
authenticated cancellation/draining, and excluded from pending hints. Handoff
checks live membership under the same Bunker lock as rejection and signing.

`swapMetadata.ts` validates optional display-only pair/logo snapshots on internal
swap intake and journal decode. `history.ts` projects them into normal Activity
swapMeta and idempotently repairs public rows without altering signed intent.
No pair is guessed for earlier transactions that lack recorded swap intent.

Internal Send may carry backend-derived `transferMeta` and a native-only MAX cap.
Unsigned review rebuilds capped MAX calls with native prefund headroom when
needed; signed intents never change. MAX grouping is blocked. Activity reuses
normal Send metadata. Internal staking uses the same queued-call coordinator.

Optional `swapContext` retains bounded internal swap review/refresh inputs.
Changing the gas payer or refreshing gas preserves the original quote expiry.
Operation identity reuse compares it; public views expose it for the shared swap
review. Group members retain validated swap/transfer metadata and context, and
swap groups must separate before review. `payerPolicy.ts` validates saved payer
identity/capability for unsigned fallback. Native MAX preserves custom calldata.
