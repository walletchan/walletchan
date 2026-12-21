# Review map by subsystem

## Files to Audit by Category

Quick reference for which files to examine based on what area of security you're reviewing.

### Credential lifecycle (storage, caching, expiry)

- `sessionCache.ts` - Export-only stable compatibility facade
- `session/inMemoryCache.ts` - Decrypted capability state and expiry timestamps
- `session/autoLockPolicy.ts` - Timeout normalization and synced setting cache
- `session/timeoutValues.ts` - Pure shared finite/Never duration allowlist
- `session/cacheAccess.ts` - Expiry-aware capability selectors and wallet predicates
- `session/teardown.ts` - All-or-nothing memory and persisted-session clearing
- `session/timeoutTransitions.ts` - Finite default and serialized timed/Never transitions
- `session/restoration.ts` - Authoritative unified/released restore, password-type binding, lease enforcement, migration, and race rechecks
- `session/persistence.ts` - Split recovery-key authority plus released password-Never compatibility
- `session/capabilityPersistence.ts` / `session/uiSurfaceLease.ts` - Exact unified general/privacy session envelope, factor binding, and trusted renderer inactivity lease
- `session/passkeyPersistence.ts` / `session/passkeyCredentialRecord.ts` - Released passkey-vault envelope migration compatibility
- `session/storage.ts` - Cross-browser native/fallback storage adapter
- `crypto.ts`, `cryptoUtils.ts` - Stable compatibility facades
- `cryptography/` - Released envelope, bounded codecs, PBKDF2 policy,
  password/vault-key AES-GCM, and credential lookup ownership
- `vaultCrypto.ts` - Stable private-key vault facade
- `vault/entryCrypto.ts` - Released password/vault-key entry transforms
- `vault/accountIntegrity.ts` - Local key/account binding proof
- `vault/generalIntegrity.ts` - Master recovery proof across API/local keys
- `vault/recordCodec.ts` - Bounded released-V1 decoder and unique-ID mutation gate
- `vault/repository.ts` - Exact `pkVault` V1 storage authority
- `vault/operations.ts` - Serialized mutations, hydration, and migration prep

### Access control (agent vs master password)

- `auth/walletUnlock.ts` / `auth/restoredSessionUnlock.ts` / `auth/sessionHydration.ts` - Explicit unlock, restored factor/privacy proof, and complete cache hydration
- `auth/masterPasswordVerification.ts` - Side-effect-free explicit master proof
- `secrets/masterAuthorization.ts` / `secrets/revealHandlers.ts` - Exact
  epoch/live-master authorization and lock-held plaintext release
- `authHandlers.ts` - Agent guards and credential/password mutations
- `background/accountManagementRouter.ts` - Agent/master guards on account and seed mutations/removal
- `sessionCache.ts` - Stable export-only password-type compatibility API
- `session/restoration.ts` - Persisted agent/master binding and successful-restore auth-epoch rotation
- `session/inMemoryCache.ts` - Password-type state and expiry enforcement

### Message passing (what crosses trust boundaries)

- `inject.ts` + `provider/contentBridge/` - Thin content-script entrypoint,
  exact message allowlists, request adapters, and privacy-bounded reverse events
- `impersonator.ts` + `provider/inpage/` - Thin inpage entrypoint, EIP-1193
  method routing, result correlation, EIP-6963, and legacy `window.ethereum`
- `background.ts` - Five-line MV3 bootstrap invocation only
- `background/bootstrap.ts` - Route/pipeline/lifecycle composition order
- `background/messagePipeline.ts` - ENS-first audience/provider gates and exact route order
- `background/composition/` - Audit-sized route-family dependencies and lifecycle registration; see its README
- `background/authRouter.ts` - Wallet-UI auth/session response and channel-lifetime contracts
- `background/bankrCredentialRouter.ts` - Remote-signer proof, master-auth epoch, atomic account/credential commit, centralized restoration, and agent plaintext block
- `background/onboardingRouter.ts` - Fresh-wallet initialization ID normalization, serialized transport, rollback/completion response contracts, and injected wallet-identity retirement
- `background/privacyRouter.ts` - Trusted-UI identity/readiness/QA-self-test/quote/review transport plus encrypted durable-operation, sync, private-exit, public-recovery, and sanitized activity orchestration
- `background/privacyRecoveryRouter.ts` - Exact trusted-UI status, explicit main-password reveal/restore, and master-only bounded rescan transport
- `background/accountStateRouter.ts` - Non-secret account reads, ordering, display names, and global/per-tab selection transport; secret mutation routes are intentionally excluded
- `background/accountManagementRouter.ts` - Master-gated legacy migration, all account/seed creation paths, centralized private-key import recovery, and double-checked Shield/sponsored/dapp-safe removal ordering
- `background/secretManagementRouter.ts` - Direct trusted-sender plaintext release plus pinned signature and ERC-7715 confirmation/rejection channel contracts
- `background/batchRequestRouter.ts` - Mixed-audience ERC-5792 capability/send/status transport and first-action-gated trusted-UI confirm/reject/edit/split decisions
- `background/delegationRouter.ts` - Trusted-UI EIP-7702 status/probe/set/revoke transport; domain handlers retain authorization and transaction preparation
- `background/crossDappBatchRouter.ts` - Source-plus-active lease fan-in and active-batch edit/reject/confirm transport
- `background/settingsRouter.ts` - Trusted-UI network registry and popup/sidepanel transport; provider add-chain prompts remain on the provider-aware boundary
- `background/dappPermissionRouter.ts` - Mixed-audience dapp account exposure, exact-sender durable request intake, and trusted-UI connection/permission decisions
- `background/providerRpcRouter.ts` - Connected-origin authorization and durable bounded read-only RPC results
- `background/providerIngress.ts` - Exact-sender origin resolution, durable provider rejection, and ERC-7715 ingress blocking
- `background/signatureValidation.ts` - Deprecated-method rejection plus bounded EIP-712 validation/sanitization before intake
- `background/chainSwitchNotification.ts` - Validated chain-switch portfolio signal, cooldown, and safe notification icon handling
- `background/walletConnectSessionRouter.ts` - Trusted-UI WalletConnect list/pair/disconnect/chain-selection transport with injected SDK handlers
- `background/watchAssetRouter.ts` - Mixed-audience EIP-747 intake/read/confirm/reject transport with durable result and token-storage ordering
- `background/chainPromptRouter.ts` - Mixed-audience EIP-3085 intake/read/confirm/reject and connected-site chain-notice transport
- `background/signingRequestRouter.ts` - Post-gate provider tx/signature intake and trusted-UI pending-request reads/decisions; domain handlers retain authorization, signing, and durable publication
- `background/transactionExecutionRouter.ts` - First-action claimed immediate/background Bankr, local PK/seed, Ledger, and per-RPC-opted-in impersonated confirmations plus non-signing internal transfer prompt intake
- `background/swapExecutionRouter.ts` - Reset-barrier-protected account-bound direct, Bankr-batch, and local-atomic swap/staking execution transport; staking aliases hard-block impersonator submission
- `background/sponsoredTransferRouter.ts` - Reset-barrier-protected submission plus fail-closed unresolved status and retryable acknowledgement transport
- `background/internalOperationBarrier.ts` - Unique `internalOperation` confirmation claims that expose independent swap/relayer effects to the global reset barrier
- `background/transactionStatusRouter.ts` - Trusted-UI transaction history, processing, failed-result, nonce-cache, enrichment, and receipt-status transport
- `background/swapBridgeDataRouter.ts` - Trusted-UI swap/bridge quote, status, chain, and token-catalog transport
- `background/tokenDataRouter.ts` - Trusted-UI token metadata/CRUD/price/image/allowance/balance, WCHAN staking-state, and bounded vault-APY transport with exact-sender avatar defense
- `background/resetRouter.ts` / `background/reset/execution.ts` - Public Shield-risk preflight, exact acknowledgement, synchronous pending-resolution barrier, restored master proof, sponsored-intent and unresolved-Safe guards, and audit-sized ordered destructive reset execution
- `background/lifecycle/` - Focused Chrome callbacks and immediate startup effects
- `privacy/deposit/` - Exact public quote plus master-only recovery derivation and independently decoded non-submittable review intent; no operation persistence, signer, or submission import
- `privacy/operations/` - Exact encrypted durable-operation codec/repository/preparation boundary with atomic index reservation; no signer or submission import
- `privacy/withdrawals/` - Wallet-wide, master-authorized private-exit preparation/execution; exact request shapes accept no public-account binding and encrypted note/relayer/proof checks remain authoritative
- `privacy/recovery/` - Explicit master-only phrase reveal/restore, non-secret key-ID-and-revision backup marker, confirmed replacement with compensation, passkey-only master-wrapper upgrade, and rebuildable-state rescan boundary
- `privacy/accountSafety.ts` / `privacy/resetSafety.ts` - Fail-closed account-removal checks and public reset-risk projection
- `walletConnect/` - WalletConnect relay audit domain: SDK lifecycle, proposal policy, claimed request dispatch, pinned confirmation adapters, durable terminal outbox, active-session keepalive, and replacement-wallet namespace teardown; see its `README.md`

### Transaction security

- `txHandlers.ts` - Implementation-free public compatibility facade
- `transactions/bankrPolicy.ts`, `bankrSession.ts`, `bankrConfirmation.ts`,
  and `bankrProcessing.ts` - pinned Bankr policy, credential restoration,
  prompt/effect ownership, and outcome publication
- `transactions/swaps/` - account/chain-locked direct, Bankr batch, and
  PK/seed atomic-7702 swap/staking orchestration with ordered ambiguity stops;
  Ledger direct execution rebinds the pinned device before every leg
- `transactions/localConfirmation.ts`, `privacyConfirmation.ts`, and
  `localExecution.ts` - pinned local confirmation, Privacy Pools authorization
  projection, key recovery, sign-once execution, and final authority gate
- `transactions/impersonatedExecution.ts` - pinned view-only confirmation,
  exact selected-endpoint opt-in, unsigned RPC submission, and ambiguity-safe
  history/result publication
- `localSigner.ts` - Private key signing (viem)
- `bankr/transport.ts`, `bankr/signing.ts`, `bankr/submission.ts`, and
  `bankr/jobs.ts` - API key sent only to fixed Bankr backend endpoints
- `requests/pendingTxStorage.ts` - Pending transaction persistence
- `sponsoredTransfers/authorization.ts`, `intentStorage.ts`, `submission.ts`,
  and `reconciliation.ts` - ERC-3009 account-pinned signing, encrypted retry
  state, sole relayer submission, and finalized ambiguous-outcome recovery
- `accounts/localEffectBoundary.ts` / `erc7715/grantBoundary.ts` - Final
  account binding before irreversible local effects or delegated grant commits
- `swap/transport.ts`, `quotes.ts`, `rpcClient.ts`, `erc20.ts`, and `permit2.ts`
  - bounded quote/RPC reads and pure approval calldata construction
- `tokens/customTokenStorage.ts`, `tokenMetadata.ts`, `nftMetadataPolicy.ts`,
  `nftMetadata.ts`, `calldataAddressCandidates.ts`, and
  `erc20CandidatePreflight.ts` - custom-token privacy/storage, remote metadata,
  and bounded simulation candidate discovery
- `simulation/simulatorOverride.ts` - read-only TxSimulator bytecode injection
  with full replacement storage, preventing live Safe proxy or other contract
  state from being interpreted through the simulator's storage layout

### Safe multisig boundaries

1. **Contract authority, not address equivalence.** Import and every
   irreversible Safe action verify a pinned canonical proxy runtime/singleton,
   supported Safe version, owners, threshold, nonce, modules, guard, fallback
   handler, and owner code at an exact block. The configuration epoch binds
   review to effect. Unknown deployments/extensions, contract or nested
   owners, arbitrary delegatecall, and unknown confirmation types fail closed.
   The bundled deployment projection contains only network aliases, released
   addresses, and code hashes from the pinned official Safe Deployments
   package; a deterministic parity test prevents generated metadata drift.
   Supported Safe transaction hashes are rebuilt from the exact chain-bound
   SafeTx EIP-712 schema rather than a broad runtime SDK barrel.

   **Combined final-owner execution:** `prepareSafeSignAndExecute` and
   `signAndExecuteSafeProposal` are wallet-UI-only, execution-phase-gated
   routes. Both re-resolve the stored proposal/owner and fully verify current
   Safe configuration, nonce, exact final-owner quorum, and native executor
   eligibility. The read-only v=1 owner-sender preview supplies no signing
   authority and is never persisted or submitted. The effect obtains an ordinary
   recovered owner signature through the existing guarded approval handler,
   checks actual-envelope gas against the user's reviewed limit, and invokes
   unchanged execution claims, session/epoch, exact-envelope simulation, and
   broadcast gates. Bankr, imported Safes, and view-only records cannot enter
   this native execution path. Failure preserves only the genuine local approval;
   retry requires another explicit execution decision.

2. **No account-type fallthrough.** A Safe row cannot enter an EOA, Bankr,
   delegated-permission, sponsored, swap, bridge, force-inclusion, or message-
   signature path through a default branch. Unsupported Safe features are
   centrally denied, and staged rollout can disable each effect tier.
   Injected connection approval grants only address visibility for an imported
   Safe. Cached owner capability and connection-network deployment do not gate
   that visibility, matching ordinary account switching. The imported-record
   and injected-feature checks remain in the background; exact-chain onchain
   verification, live owner eligibility, quorum, and session authorization remain
   mandatory at review/signing/execution boundaries. Unsigned draft creation
   uses only the configured RPC live nonce and imported version/configuration
   binding so the request screen can paint promptly. It cannot approve, publish
   an acknowledgement, or execute; full live verification must match the stored
   proposal epoch before any signing/submission. A nonce read is allocation
   input, never authority evidence. Connecting never promotes
   an observe-only or blocked Safe to a signer. WalletConnect's negotiated
   chain/method eligibility remains separate and unchanged.

3. **Service data is coordination only.** Safe reads and writes go directly to
   Safe's official gateway; there is no WalletChan backend route or server
   credential. The bounded Config Service registry accepts transaction targets
   only under `https://api.safe.global/tx-service/*`, rejects redirects,
   duplicate/malformed chain IDs, unsafe public RPC fallbacks, and non-EVM
   networks, and is cached only in service-worker memory. Hidden and custom
   WalletChan chains are matched only by numeric chain ID. The extension
   reconstructs every transaction, recomputes `safeTxHash`, recovers each EOA
   confirmation, binds it to a distinct current owner, and excludes unsupported
   types from quorum. A service refresh may add validated confirmations or an
   execution hash, but it cannot downgrade a locally claimed/prepared/broadcast
   effect, discard an unpublished local confirmation, or erase deterministic
   outer transaction evidence. Terminal execution still passes through receipt
   reconciliation so provider/ERC-5792 results and same-nonce competitors are
   settled exactly once.

4. **Owner discovery is one-address opt-in.** The trusted UI sends one selected
   local account ID. The background resolves it afresh and accepts only a
   Bankr/private-key/seed/Ledger/Trezor record before disclosing that one
   address to Safe.
   It never batches all wallet addresses. Progressive discovery batches the
   intersection of visible WalletChan networks and Safe's live registry, not
   owners: hidden chains cause no owner disclosure, and each bounded page
   re-resolves the same selected account ID and returns verified results
   incrementally. The initial count-only page performs no Safe owner request;
   it only computes the visible Safe-supported total. Manual Safe-address
   probing is separate and does not disclose owner accounts.

   Foreground proposal refresh is also exact-account and exact-chain scoped.
   The trusted UI supplies one Safe account ID and the proposal's chain ID; the
   background resolves both against the stored Safe record, then directly
   re-verifies that address through the configured RPC. It does not repeat
   Transaction Service discovery, broaden owner discovery, or disclose a local
   owner address. Safe security may omit the chain ID to re-verify every
   previously imported snapshot while concurrently checking only missing
   visible Safe-supported networks through the Transaction Service. Newly
   found addresses still require exact onchain verification before their
   chain-keyed snapshot is merged; discovery errors cannot downgrade or fail
   successful known-chain RPC verification. The connected-dapp dock treats
   this verified snapshot map as presentation eligibility: all visible chains
   remain listed, while unverified chain IDs are disabled rather than being
   offered as a provider switch.

5. **One pinned owner per authorization.** Each approval chooses one current
   Bankr/private-key/seed/Ledger/Trezor record and repeats live authority checks
   immediately before releasing its signature. Ledger and Trezor use their
   central device/path-bound SafeTx EIP-712 signers and repeat that public
   metadata binding after hardware approval. Impersonator and Safe records
   cannot sign.
   Account-type eligibility is defined only by the exhaustive
   `safe/accountTypePolicy.ts` matrix; discovery, stored confirmation decoding,
   authorization, execution, and renderer filtering must use its guards rather
   than maintain independent allowlists.
   Agent passwords may approve ordinary proposals but cannot reveal PK/seed
   secrets or make future authority changes. The confirmation renderer does
   not collect another password: Bankr credentials and local keys are resolved
   only from the live expiry-checked cache or the same bounded native-session
   restoration used by ordinary transaction/signature confirmation. A missing
   capability fails closed as locked. The auth epoch is captured only after
   restoration and is rechecked after asynchronous signing and immediately
   before outer execution broadcast.

6. **Ambiguity is durable.** First-action claims own approval, publication,
   and execution effects. Periodic Safe sync and direct Transaction Service
   reconciliation preserve a claim that is still owned by a live worker
   operation, including a long Ledger device prompt. The in-memory active-claim
   registry is intentionally empty after worker restart, so startup recovery
   can immediately repair every durable interrupted claim. A completed owner
   approval merges into the current locked confirmation set rather than
   replacing approvals that arrived while hardware signing was pending. Exact
   signed outer execution bytes and their
   deterministic hash are persisted before native broadcast. Token-funded
   execution instead persists the deterministic EntryPoint UserOperation hash
   before Pimlico broadcast; no UserOperation signature, authorization, quote,
   paymaster data, or calldata is stored. Lost RPC responses are
   reconciled immediately by a bounded poller and resumed by a dedicated
   30-second MV3 alarm plus startup recovery. Read-only reconciliation tries
   the configured RPC before pinned built-in/canonical endpoints. It
   distinguishes a valid null receipt from transport/RPC failure; only the
   former is evidence that a healthy endpoint has not indexed the transaction.
   Receipt and Safe nonce are authoritative, and only identical signed bytes
   may be resent. Any durable execute claim, transaction/UserOperation hash, or serialized envelope
   rejects a second prepare/send path even when display state is stale. Reset
   and Safe removal fail while effects are unresolved. `safeTxHash` is proposal
   identity only and is never returned as an onchain transaction result.
   On service-worker startup, an interrupted approval claim may return to its
   prior retryable local state because no signature was published; an
   interrupted publication is always made ambiguous, and execution becomes
   retryable only when neither a deterministic hash nor serialized bytes were
   persisted. Otherwise exact-envelope reconciliation remains mandatory.

7. **Executor selection is explicit and bounded.** The UI defaults outer
   execution to a WalletChan-controlled private-key/seed/Ledger/Trezor owner
   when one is available, but may select another local
   private-key/seed/Ledger/Trezor account to pay native gas. Bankr,
   impersonator, and Safe records never fall through to the local outer signer.
   Ledger and Trezor execution reuse their central device/path-bound
   transaction signers, reserve the exact EOA nonce, and
   persists the same deterministic signed envelope before broadcast. The
   background resolves the selected account ID afresh, validates
   the shared gas override quantities, rechecks live quorum/configuration, and
   simulates the exact immutable `execTransaction` envelope immediately before
   the serialized transaction crosses the RPC boundary. If that simulation
   reverts, execution remains blocked by default. The trusted WalletChan UI may
   retry only after the user accepts the shared likely-to-fail warning; the
   background recognizes only literal boolean `true` and still performs every
   account, auth-epoch, quorum, nonce, configuration, fee, serialization, and
   duplicate-submit check before broadcast.
   At quorum, eligible private-key/seed executors may select an address-pinned
   catalog ERC-20 through the shared fee selector. Option discovery and quote
   preparation use that exact executor on the Safe's chain. Confirmation
   consumes the single-use quote only for the same proposal, executor account,
   address, and outer call, then repeats live Safe quorum/configuration,
   auth-epoch, delegation, nonce, allowance, balance, and exact-envelope
   simulation checks. Bankr, Ledger, impersonator, and Safe records do not enter
   this Safe fee-payment path.
   Every Safe proposal explicitly uses the trusted-UI-only Safe simulation
   route, including unsigned proposals that do not yet have an outer execution
   request. Its asset-delta pass discovers candidates by tracing the reviewed
   underlying calls directly and by bounded calldata extraction; it never
   accepts a Safe proxy's non-empty access list for an unsupported ERC-7821
   `execute` selector as evidence that call assets were visited. Once quorum
   exists, review-time simulation treats the exact signed outer envelope as
   the revert authority. The separate Safe-address bytecode pass may contribute
   asset deltas, but cannot override that verdict because installing simulator
   code at the Safe necessarily replaces the proxy runtime and makes Safe
   self-calls unrepresentative. The composite route is read-only and carries
   no credential or signing capability.
   EOA residual-approval cleanup also supports Bankr on Bankr-supported
   chains through the existing atomic executor. Single-request conversion
   retains the original Bankr credential tag, and generated revokes share
   their parent source authorization without an independent dapp result.
   Account/chain validation, opaque evidence checks, request claims, and
   exact-call fee-quote binding remain mandatory for every mutation.
   Residual-approval cleanup is a separate trusted-UI mutation. It is allowed
   only for a zero-signature editable proposal. The route accepts only opaque
   token/spender evidence bound to the exact proposal fingerprint; it never
   accepts renderer-authored cleanup calldata or addresses. The background
   re-verifies the stored Safe account, chain support, live
   singleton/version/configuration, proposal identity, and call limit, then
   rebuilds the same nonce and route with final zero-value Safe CALLs carrying
   canonical `approve(spender, 0)` calldata. Signed, claimed, executing,
   rejection, stale-evidence, or otherwise immutable proposals fail closed;
   renderer policy cannot bypass these checks.

8. **Signed rejection is onchain only.** Local cancellation rejects only a
   proposal with zero supported and zero unsupported collected confirmations.
   Once any signature exists, the trusted-UI-only
   `startSafeProposalRejection` route verifies the live configuration and exact
   executable nonce, then constructs only the canonical zero-value, empty-data
   Safe self-call at that nonce. It reuses the ordinary per-owner signature,
   publication, threshold, executor, auth-epoch, simulation, and ambiguity
   gates. The original proposal is not marked cancelled and provider/ERC-5792
   outcomes are not failed until the rejection execution receipt confirms.
   Pending signed proposals cannot be hidden as a substitute for rejection.
   Trusted-UI-only `discardUnsignedSafeRejection` removes only uncommitted
   canonical WalletChan rejection drafts under the signing storage lock. It
   preserves supported/unsupported signatures and all execution evidence, and
   refuses an active effect claim. Unsigned rejection drafts stay out of inbox,
   Activity, and badge counts; publication still requires a saved signature.

   Safe Activity's optional `executionAt` is non-authoritative display metadata:
   timestamps cannot authorize signing, alter nonce/hash identity, or settle a
   proposal. Receipt authority is unchanged; a failed block-time lookup uses
   observation time and cannot prevent verified settlement.

9. **Nonce allocation is fresh and atomic; replacement is explicit.** Ordinary
   wallet, provider, WalletConnect, ERC-5792, and Safe-swap intake first reads
   verified onchain Safe state, then allocates the lowest unreserved nonce under
   the same storage lock that persists the proposal.
   Unresolved local and service-verified requests reserve nonces; terminal and
   hidden records do not. The trusted-UI-only `changeSafeProposalNonce` route
   accepts a canonical bounded decimal string, re-verifies the Safe directly
   onchain, rejects values below the live nonce, and atomically replaces only a
   zero-signature draft/future request. Calls, Safe/account/chain identity,
   configuration epoch, creation time, and provider route remain immutable.
   Existing signatures, unsupported confirmations, effect claims, execution
   hashes, signed bytes, and canonical rejection proposals all fail closed.
   Choosing an occupied nonce is therefore possible only through the explicit
   Advanced details pencil action; automatic allocation never selects one.
   A future nonce is not an approval-authority boundary: owner authorization
   accepts a freshly verified live nonce less than or equal to the reviewed
   proposal nonce, so queued requests may collect and publish signatures. It
   still rejects if the live nonce has advanced past the proposal. Estimation
   and execution retain the stricter equality check immediately before signing
   and again before broadcast, so no queued Safe transaction can execute out
   of order. When a queued nonce becomes current, reconciliation recomputes
   readiness only from already validated durable confirmations and the freshly
   verified threshold; it rechecks effect/execution claims under the proposal
   storage lock so it cannot overwrite an approval or broadcast in flight.
   The sole terminal-record reuse is an atomic reactivation of the same
   `safeTxHash` after a zero-signature local cancellation that has no purpose,
   onchain-rejection link, effect claim, execution hash, or serialized bytes.
   It replaces the already-rejected route with the freshly reviewed request
   route. Signed, published, prepared, broadcast, failed, replaced, and
   onchain-rejected identities are never reset through this path.

### Extension permissions

- `manifest.json` - Permissions, host permissions, CSP, externally_connectable

---
