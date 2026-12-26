# Batch security map

`../batchTxHandlers.ts` is an implementation-free compatibility facade.
Focused boundaries in this directory are:

- `batchTxEncoding.ts`: pure ERC-7821 encoding and self-recursion policy.
- `batchRequestIntake.ts`: validated `wallet_sendCalls` two-record commit.
- `batchRequestStatusHandlers.ts`: pending-call controls and origin-scoped status.
- `approvalCleanup.ts`: pinned PK/seed and EIP-7702 capability gate for
  canonical single or atomic bulk post-request approval revocation.
- `bundleStatusStorage.ts`: locked released `bundleStatuses` repository,
  retention, and bounded history.
- `batchBankrExecution.ts`: pinned Bankr confirmation and path selection.
- `batchBankrProcessing.ts`: Bankr submission, receipt projection, and
  terminalization after the final authorization boundary.
- `batchLocalConfirmation.ts`: PK, seed and GridPlus confirmation, path selection and GridPlus delegation review checks.
- `batchLocalKeyRecovery.ts`: exact-account master/agent/Never key recovery.
- `batchForceInclusionPolicy.ts`: OP Stack-only local batch eligibility and
  lazy processor selection; Arbitrum remains single-transaction-only.
- `batchSequentialExecution.ts`: non-atomic nonce/broadcast state machine.
- `batchAtomic7702Execution.ts`: atomic authorization and sign-once state machine.
- `batchCapabilities.ts`: local default-delegate discovery for eligible EOAs on
  accepted chains. Skip chains with set-code support explicitly disabled.
  Other EOA candidates share in-flight delegate probes
  isolated by account, address, chain and RPC.
- `batchLocalAuthorization.ts`: final pinned-account and transport check at
  the local RPC effect boundary.
- `batchLocalCoordinator.ts`: stable local entry points and explicit executor
  wiring only.
- `batchSingleExecution.ts`: one-call PK/seed shortcut and bundle publication.
- `batchCompletionTracking.ts`: atomic and sequential receipt-to-bundle
  terminal status mirroring.
- `batchFailure.ts`: shared durable failure publication.
- `batchExecutionRuntime.ts`: shared duplicate-processing state.
- `batchGasEnrichment.ts`: best-effort post-broadcast fee enrichment.

Dependency direction is encoding/storage policy → authorization/credential
resolution → execution. Intake and status modules cannot sign; encoding cannot
read wallet state; execution modules must revalidate immediately before their
irreversible transport effect.

Local effect order is fixed: resolve and consume the account-pinned request,
restore only that account's key, choose single/atomic/sequential execution,
acquire the request effect lease, prepare/sign, re-resolve the exact account,
revalidate origin or WalletConnect authority as the final await, then begin the
RPC effect. Atomic EIP-7702 authorization is created only after delegate and
nonce policy, and the exact reviewed calls remain pinned through publication.

Sequential execution assigns nonces and history first, then broadcasts one leg
at a time. A definite or ambiguous outcome stops the unsent tail. Completion
tracking owns only the later aggregate bundle status and notification; it never
re-enters credential or signing paths.

GridPlus batches use the same single/sequential/atomic executors through
`eoaExecution/signer.ts`. Atomic setup is shared with cross-dapp execution in
`eoaExecution/authorization.ts`; no GridPlus-specific batch lifecycle exists.
GridPlus supports token gas and Privacy Pools through their respective
coordinators when enabled. Batch force inclusion remains unsupported.

Before asynchronous GridPlus handoff, `batchLocalConfirmation.ts` requests a
pairing check from the EOA signer so a disconnected device leaves the batch
available for review. The signing operation repeats live identity checks.

`batchChainMetadata.ts` projects custom chain metadata for single, sequential and atomic local batches.
