# Fee payment domain

This directory owns WalletChan's fee-payment execution strategy. Native fees
continue through existing transaction handlers. Address-pinned ERC-20 tokens use the
official WalletChan EIP-7702 Stateless DeleGator, EntryPoint v0.7, and Pimlico's
ERC-20 paymaster/bundler through a WalletChan proxy.

Implemented modules:

- `constants.ts` pins EntryPoint and delegate identities.
- `tokens.ts` is the chain/token capability allowlist.
- `pimlicoTypes.ts` defines the provider boundary.
- `pimlicoClient.ts` performs bounded, strict JSON-RPC calls.
- `errors.ts` maps known provider failures to actionable confirmation copy.
- `userOperation.ts` encodes and signs WalletChan delegate UserOperations.
- `authorization.ts` owns first-use third-party EIP-7702 authorization.
- `paymaster.ts` computes the token bound and exact approval.
- `prepareUserOperation.ts` assembles the final unsigned provider envelope.
- `executionSupport.ts` checks allowance and balance and polls for verified receipts for single and batch execution.
- `chainState.ts` owns delegation, nonce, balance, and allowance reads.
  It batches catalog balances only for review and retains unknown balances on RPC failure.
- `capabilities.ts` gates pinned single/ERC-5792/cross-dapp/Safe-execution
  requests and account types. It keeps zero balances visible as disabled options
  and skips the delegation read when every catalog balance is zero.
- `crossDappRequest.ts` resolves the active assembled batch and projects its
  exact ordered calls from background-owned storage.
- `quotes.ts` owns short-lived exact-call quote pinning and one-time consume.
- `quoteValidation.ts` rechecks live nonce and delegation bindings at confirm.
- `signing.ts` chooses local, recovered-signer-verified Bankr or guarded GridPlus EIP-712 signing.
- `submission.ts` hashes and persists before broadcast, then classifies definite
  rejection versus an outcome-unknown transport response.
- `receiptValidation.ts` requires a matching onchain EntryPoint event before
  accepting a bundler receipt.
- `execution.ts`, `batchExecution.ts`, `crossDappBatch/feePayment.ts`, and
  `safe/feePaymentExecution.ts` recheck, sign, submit, and reconcile their
  request families.
- `pendingOperations.ts` and `recovery.ts` own bounded MV3 receipt recovery.

Keep provider data separate from locally constructed executable calldata and
keep `background.ts` routing-only. A real authorization, calldata envelope, or
UserOperation signature must never be persisted. Recovery stores the
deterministic UserOperation hash and public routing fields immediately before
broadcast; a definite provider rejection removes it, while an ambiguous
response retains it for receipt reconciliation without retrying.

Safe execution uses the same exact-call pipeline for the reviewed outer
`execTransaction` call. Its quote additionally binds the Safe proposal ID and
currently selected private-key/seed/GridPlus executor. Changing executor invalidates the
renderer quote. The Safe proposal stores only the deterministic UserOperation
hash and public executor/fee-token metadata while pending; verified EntryPoint
finality supplies the real onchain transaction hash returned to a waiting dapp.

Cross-dapp execution uses a separate quote family bound to the active batch's
background-resolved account and exact calls. Recovery stores only the
deterministic hash plus bounded public transaction/bundle IDs, never the staged
calls. A matching onchain EntryPoint event supplies the single real transaction
hash fanned back to every originating dapp.

Ledger and impersonator accounts fail closed at capability discovery. Ledger
remains native-gas-only even when its address already has WalletChan's official
delegate onchain. GridPlus uses its existing device typed-data signer,
current-nonce authorization and a final synchronous device/session/source check
after asynchronous pre-broadcast preparation.
