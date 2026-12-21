# Extension directory snapshot

This is a historical inventory. For current ownership, use the source and test domain READMEs. Do not extend this tree.

## File Structure

```
src/
├── chrome/
│   ├── impersonator.ts      # Thin inpage build entrypoint
│   ├── provider/inpage/     # EIP-1193 state, routing, results, discovery
│   ├── provider/contentBridge/ # Page/runtime allowlists and request adapters
│   ├── dapp/rpcForwarding.ts # Page-local dapp RPC discovery + safe read-only forwarding
│   ├── inject.ts            # Thin content-script build entrypoint
│   ├── background.ts        # Five-line MV3 bootstrap entrypoint
│   ├── background/          # Message transport audit domain (see README.md)
│   │   ├── bootstrap.ts     # Route/pipeline/lifecycle composition only
│   │   ├── messagePipeline.ts # Ordered ENS/audience/provider/route pipeline
│   │   ├── composition/     # Audit-sized route-family and lifecycle wiring
│   │   ├── messageAccessPolicy.ts # Exhaustive wallet-UI/provider audience
│   │   ├── authRouter.ts    # Wallet-UI auth/session delegation
│   │   ├── bankrCredentialRouter.ts # Atomic Bankr credential/account update transport
│   │   ├── onboardingRouter.ts # Fresh-wallet lifecycle transport
│   │   ├── privacyRouter.ts # Readiness, quote, operation, sync, and recovery transport
│   │   ├── privacyRecoveryRouter.ts # Explicit export/restore/rescan transport
│   │   ├── accountStateRouter.ts # Non-secret account state/selection
│   │   ├── accountManagementRouter.ts # Master-gated account/seed mutations
│   │   ├── secretManagementRouter.ts # Reveal and signing confirmation transport
│   │   ├── batchRequestRouter.ts # ERC-5792 intake/status/decisions
│   │   ├── delegationRouter.ts # EIP-7702 status/probe/set/revoke transport
│   │   ├── crossDappBatchRouter.ts # Multi-source batch assembly/decisions
│   │   ├── gasSimulationRouter.ts # Gas and asset-preview transport
│   │   ├── swapBridgeDataRouter.ts # Swap/bridge quote and catalog transport
│   │   ├── tokenDataRouter.ts # Token metadata/storage/price/balance transport
│   │   ├── dappPermissionRouter.ts # Dapp connection/permission prompts
│   │   ├── providerRpcRouter.ts # Origin-authorized durable read-only RPC transport
│   │   ├── providerIngress.ts # Connected-origin/rejection/ERC-7715 ingress helpers
│   │   ├── signatureValidation.ts # Provider signature/EIP-712 intake validation
│   │   ├── chainSwitchNotification.ts # Connected-site chain-change effects/cooldown
│   │   ├── resetRouter.ts # Shield-risk acknowledgement and reset transport
│   │   ├── reset/          # Master-only destructive reset execution
│   │   ├── lifecycle/      # Chrome registration/startup audit domain (see README.md)
│   │   ├── watchAssetRouter.ts # EIP-747 prompt transport
│   │   ├── chainPromptRouter.ts # EIP-3085 and chain notices
│   │   ├── signingRequestRouter.ts # Single tx/signature intake, reads, rejection/cancel
│   │   ├── transactionExecutionRouter.ts # Bankr/local confirmation and transfer intake
│   │   ├── swapExecutionRouter.ts # Account-bound Bankr/local swap transport
│   │   ├── sponsoredTransferRouter.ts # Sponsored submission/status/ACK transport
│   │   ├── internalOperationBarrier.ts # Reset-aware internal effect claims
│   │   └── transactionStatusRouter.ts # History, processing, result, receipt transport
│   ├── authTransition.ts    # Serialized auth mutations + WebAuthn ceremony invalidation
│   ├── sessionCache.ts      # Export-only auth-session compatibility facade
│   ├── session/             # Session-state audit domain (see README.md)
│   │   ├── inMemoryCache.ts # Decrypted capability state + expiry timestamps
│   │   ├── autoLockPolicy.ts # Timeout normalization and synced setting cache
│   │   ├── cacheAccess.ts  # Expiry-aware selectors and wallet predicates
│   │   ├── teardown.ts     # All-or-nothing memory/session clearing
│   │   ├── timeoutTransitions.ts # Default and timed/Never transitions
│   │   ├── restoration.ts # Serialized unified + released-envelope recovery
│   │   ├── capabilityPersistence.ts # Unified general/privacy key capability + lease
│   │   ├── uiSurfaceLease.ts # Trusted renderer presence and last-close timer
│   │   ├── persistence.ts   # Split recovery half + released password envelope
│   │   ├── passkeyPersistence.ts # Native Never passkey-vault envelope
│   │   ├── passkeyCredentialRecord.ts # Exact passkey-session record codec
│   │   └── storage.ts       # Cross-browser session-storage adapter
│   ├── authHandlers.ts      # Stable factor/credential/password-management facade
│   ├── auth/                # Authentication audit domain (see README.md)
│   │   ├── walletUnlock.ts  # Modern master/agent and legacy unlock routing
│   │   ├── restoredSessionUnlock.ts # Factor/privacy proof for cold capabilities
│   │   ├── sessionHydration.ts # Atomic credential/key cache hydration
│   │   ├── legacyVaultKeyMigration.ts # Legacy general/private-key migration
│   │   ├── masterPasswordVerification.ts # Side-effect-free current/legacy master proof
│   │   ├── agentFactorHandlers.ts # Agent-password setup/removal policy and commits
│   │   ├── bankrCredentialUpdate.ts # Prepared Bankr credential mutation boundary
│   │   ├── masterPasswordRotation.ts # Atomic current/legacy password rotation
│   │   └── sessionTermination.ts # Manual lock ordered with secret/account mutations
│   ├── secretRevealHandlers.ts # Stable master-only reveal facade
│   ├── masterAuthorization.ts # Stable exact-epoch/live-master facade
│   ├── secrets/             # Linearized plaintext release (see README.md)
│   ├── delegatedAuthorityPolicy.ts # Stable delegated-authority policy facade
│   ├── delegationHandlers.ts # Stable EIP-7702 handler facade
│   ├── delegationStorage.ts # Stable custom-delegate storage facade
│   ├── delegation/          # EIP-7702 management audit domain (see README.md)
│   │   ├── authorityPolicy.ts # Canonical-default/custom master + epoch rules
│   │   ├── status.ts       # Onchain delegation status projection
│   │   ├── probe.ts        # ERC-7821 capability probe
│   │   ├── setRequest.ts   # Set validation, re-probe, and authorization capture
│   │   ├── revokeRequest.ts # Agent-capable authority-reducing request intake
│   │   ├── requestConstruction.ts # Pure pinned type-4 self-call builder
│   │   ├── requestQueue.ts # Locked durable save-before-notify boundary
│   │   └── storage.ts      # Locked exact-shape customDelegates repository
│   ├── onboardingInitialization.ts # Stable fresh-wallet initialization facade
│   ├── onboarding/          # Fresh-wallet setup audit domain (see README.md)
│   │   ├── state.ts         # Marker codec, completeness, and recovery state
│   │   ├── lifecycle.ts     # Begin/status/complete/rollback orchestration
│   │   └── credential.ts    # First general-vault credential commit
│   ├── passkeyUnlock.ts     # Stable biometric orchestration facade
│   ├── passkeyUnlockCrypto.ts # Compatibility facade for passkey record/crypto/storage APIs
│   ├── passkey/             # WebAuthn-PRF audit domain (see README.md)
│   │   ├── status.ts        # Status and explicit/cached-master preflight
│   │   ├── setup.ts         # Atomic V1/V2 setup and mnemonic-vault commit
│   │   ├── hydration.ts     # V1/V2 unwrap and master-session hydration
│   │   ├── removal.ts       # Recovery proofs and factor removal
│   │   ├── record.ts        # Passkey V1/V2 record codec
│   │   ├── keyWrapping.ts   # Purpose-separated PRF/HKDF key wrapping
│   │   ├── sessionBinding.ts # Stable passkey-factor/session fingerprint
│   │   └── repository.ts    # Validated passkey record storage
│   ├── mnemonicStorage.ts # Stable mnemonic-vault compatibility facade
│   ├── mnemonic/            # Mnemonic/seed-account audit domain (see README.md)
│   │   ├── record.ts        # Validated released/current V1/V2 record codec
│   │   ├── crypto.ts        # Pure password/key/AAD/key-check transformations
│   │   ├── repository.ts    # Locked mnemonicVault storage repository
│   │   ├── operations.ts    # Store/read/remove coordination
│   │   ├── recovery.ts      # V2 preparation, verification, and password rotation
│   │   ├── derivation.ts    # Pure bounded BIP39/BIP44 operations
│   │   ├── masterAccess.ts  # Master-only call-stack mnemonic capability
│   │   ├── integrity.ts     # Master recovery + seed-account binding proof
│   │   ├── addressPreview.ts # Secret-free public-address preview
│   │   ├── accountPersistence.ts # Collision, compensation, and cache refresh
│   │   └── accountHandlers.ts # Master-only add/derive orchestration
│   ├── privacy/             # Privacy Pools recovery audit domain (see README.md)
│   │   ├── types.ts         # Released V1 record and status contracts
│   │   ├── record.ts        # Exact bounded privacyVault codec
│   │   ├── crypto.ts        # BIP39, AES-GCM AAD, and passkey-HKDF primitives
│   │   ├── repository.ts    # Exact privacyVault storage authority
│   │   ├── vault.ts         # Password/passkey unlock and factor lifecycle prep
│   │   ├── passkey.ts       # Locked pre-Shield biometric compatibility commit
│   │   ├── identity.ts      # Locked idempotent first-Private-mode initialization
│   │   ├── protocol/        # Pinned SDK primitive and packaged-artifact boundary
│   │   ├── deployment/      # Exact build-profile manifest, bounded reads, fail-closed check
│   │   ├── deposit/         # Public ETH quote + master-only non-submittable review intent
│   │   ├── operations/      # Encrypted durable operation + atomic deposit-index reservation
│   │   ├── prover/          # Exact offscreen port, fixed fixtures, packaged worker
│   │   └── readiness.ts     # Deployment-first readiness composition
│   ├── vaultCrypto.ts       # Stable private-key vault compatibility facade
│   ├── vault/               # Private-key vault audit domain (see README.md)
│   │   ├── entryCrypto.ts   # Released password/vault-key transformations
│   │   ├── accountIntegrity.ts # Stored local-key/account binding validation
│   │   ├── generalIntegrity.ts # Master recovery proof for API/private-key secrets
│   │   ├── repository.ts    # Exact pkVault V1 storage authority
│   │   └── operations.ts    # Serialized mutation/hydration/migration prep
│   ├── txHandlers.ts        # Stable transaction/signature compatibility facade
│   ├── transactions/        # Transaction coordinator audit domain (see README.md)
│   │   ├── requestIntake.ts # Provider validation and pinned prompt intake
│   │   ├── runtime.ts       # Results, pinned accounts, and process state
│   │   ├── localConfirmation.ts # PK/seed preflight and key/session recovery
│   │   ├── privacyConfirmation.ts # Shield/ragequit authorization projection
│   │   ├── localExecution.ts # Sign-once preparation, final authority gate, and publication
│   │   ├── noncePolicy.ts # Explicit nonce validation and unsupported-mode exclusions
│   │   ├── nonceReview.ts # Pinned PK/seed/Ledger/Trezor nonce preview for trusted transaction review
│   │   ├── replacementPolicy.ts # Strict pending-RPC projection and fee bump policy
│   │   ├── replacementPreparation.ts # History/account-bound cancel/speed-up review creation
│   │   ├── bankrConfirmation.ts # Pinned Bankr confirmation and effect leasing
│   │   ├── bankrProcessing.ts # Remote result/history publication
│   │   ├── requestActions.ts # Reject and cancellation terminalization
│   │   ├── swaps/           # Locked direct, Bankr batch, and atomic-7702 swaps
│   │   └── failure.ts       # Durable failure/history/notification publication
│   ├── batchTxHandlers.ts   # Implementation-free ERC-5792 compatibility facade
│   ├── batch/               # ERC-5792 audit domain (see README.md)
│   │   ├── batchCapabilities.ts # Connected-account capability/delegate probes
│   │   ├── batchRequestIntake.ts # Pinned two-record wallet_sendCalls commit
│   │   ├── batchBankrExecution.ts # Bankr confirmation and publication
│   │   ├── batchLocalConfirmation.ts # PK/seed recovery and path selection
│   │   ├── batchLocalAuthorization.ts # Final account/transport RPC gate
│   │   ├── batchSingleExecution.ts # One-call local shortcut
│   │   ├── batchSequentialExecution.ts # Ordered ambiguity-aware local legs
│   │   ├── batchAtomic7702Execution.ts # EIP-7702 atomic sign-once execution
│   │   └── batchCompletionTracking.ts # Receipt-to-bundle terminal mirroring
│   ├── crossDappBatchHandlers.ts # Export-only cross-dapp batch facade
│   ├── crossDappBatch/      # User-assembled multi-origin batch audit domain
│   │   ├── storage.ts       # Released staged-call schema and storage key
│   │   ├── lifecycle.ts     # Source grouping, cancellation, epoch commits
│   │   ├── intake.ts        # Pinned tx/bundle staging
│   │   ├── staging.ts       # Edit, remove, and reject terminalization
│   │   ├── confirmation.ts  # Lock, encode, history, signer composition
│   │   ├── bankr.ts         # Pinned Bankr submit boundary
│   │   ├── local.ts         # PK/seed EIP-7702 sign-once boundary
│   │   └── completion.ts    # Source-aware result and receipt fan-out
│   ├── signatures/          # Signature confirmation audit domain (see README.md)
│   │   ├── requestSigner.ts # Method-specific signer parameter selection
│   │   ├── confirmationPolicy.ts # Shared signer, SIWE, and pinned-account preflight
│   │   ├── confirmationHandlers.ts # Local/Bankr orchestration and final release gate
│   │   └── eip712/          # Pure typed-data policy audit domain (see README.md)
│   │       ├── validator.ts # Bounded parsing and validation ordering
│   │       ├── delegationPolicy.ts # Raw ERC-7710 rejection
│   │       ├── schemaValidation.ts # Graph/type/depth validation
│   │       ├── sanitization.ts # Schema-only signing projection
│   │       └── types.ts     # Validation result contract
│   ├── erc7715PermissionHandlers.ts # Stable ERC-7715 permission facade
│   ├── pendingErc7715PermissionStorage.ts # Stable ERC-7715 persistence facade
│   ├── erc7715/             # ERC-7715/ERC-7710 audit domain (see README.md)
│   │   ├── methods.ts       # Method recognition and capabilities
│   │   ├── preflight.ts     # Stable local preflight facade
│   │   ├── preflightNormalization.ts # Pure request normalization
│   │   ├── preflightRpc.ts  # Bounded delegate/Permit2 RPC reads
│   │   ├── preflightEligibility.ts # Account/delegate eligibility orchestration
│   │   ├── pendingPermissionRequest.ts # Account-pinned prompt construction
│   │   ├── requestHandler.ts # Provider dispatch and durable prompt intake
│   │   ├── confirmation.ts  # Master-only approval/rejection
│   │   ├── revocation.ts    # Account-pinned revoke transaction intake
│   │   ├── onchainStatus.ts # Live grant verification and revocation sync
│   │   ├── registry.ts      # Stable local validation facade
│   │   ├── permissionTypes.ts # Fixed permission/rule vocabulary
│   │   ├── ruleValidation.ts # Expiry rule validation
│   │   ├── permissionValidation.ts # Permission schema/exposure validation
│   │   ├── caveats.ts       # Stable local caveat facade
│   │   ├── caveatDefinitions.ts # Canonical enforcers and caveat types
│   │   ├── caveatEncoding.ts # Fixed-width DeleGator term encoding
│   │   ├── caveatBuilder.ts # Permission-to-caveat selection
│   │   ├── delegationSigning.ts # WalletChan-owned ERC-7710 encoding
│   │   ├── grantStorage.ts  # Master-authorized atomic grant commits
│   │   ├── pendingRequestStorage.ts # Locked prompt repository
│   │   └── resultStorage.ts # Injected/WalletConnect result bridge
│   ├── sidepanelManager.ts  # Stable export-only sidepanel compatibility facade
│   ├── extensionPopup.ts    # Stable export-only request-surface facade
│   ├── windowing/           # Browser/mode policy, panel verification, popup effects
│   ├── cryptoUtils.ts       # Stable cryptographic-codec/KDF facade
│   ├── crypto.ts            # Stable credential/vault-key crypto facade
│   ├── cryptography/        # Bounded codecs, PBKDF2, AES-GCM, credential IO
│   ├── vaultCrypto.ts       # Stable private-key vault compatibility facade
│   ├── vault/               # Private-key vault audit domain (see README.md)
│   │   ├── entryCrypto.ts   # Released password/vault-key transformations
│   │   ├── accountIntegrity.ts # Local key/account binding validation
│   │   ├── generalIntegrity.ts # Master recovery proof
│   │   ├── repository.ts    # Exact pkVault V1 storage authority
│   │   └── operations.ts    # Serialized mutation/hydration/migration prep
│   ├── mnemonicStorage.ts   # Stable facade over the focused mnemonic-vault layers above
│   ├── types.ts             # Account and vault type definitions
│   ├── localSigner.ts       # Stable local-signing compatibility facade
│   ├── localSigning/        # Local signer audit domain (see README.md)
│   │   ├── messageSigner.ts # Personal-message and EIP-712 policy
│   │   ├── transactionSigner.ts # Transaction and EIP-7702 preparation
│   │   ├── transactionBroadcast.ts # Sign-once raw-RPC effect boundary
│   │   └── client.ts       # Viem client and bounded RPC transport
│   ├── eip712Validator.ts # Stable policy-free typed-data facade
│   ├── accountStorage.ts    # Stable account-metadata compatibility facade
│   ├── accounts/            # Account identity/selection audit domain (see README.md)
│   │   ├── repository.ts    # accounts record, normalization, ordering, queries
│   │   ├── selectionStorage.ts # Global/per-tab selection and stale-ID repair
│   │   ├── bankrStorage.ts  # Atomic Bankr account + credential metadata
│   │   ├── localStorage.ts  # Private-key/view-only metadata mutations
│   │   ├── seedStorage.ts   # Seed-derived account metadata
│   │   ├── seedGroupStorage.ts # Non-secret recovery-group metadata
│   │   ├── legacyMigration.ts # Serialized pre-multi-account migration
│   │   ├── tabResolver.ts   # Connected-dapp-only per-tab account scope
│   │   ├── localKeyResolver.ts # Session-restoring local signer key lookup
│   │   └── localEffectBoundary.ts # Final identity check before local effects
│   ├── dapp/                # Dapp authorization/privacy audit domain (see README.md)
│   │   ├── requestPolicy.ts # Exact top-level Chrome origin authorization
│   │   ├── accountScope.ts  # Approved/pending per-tab scope
│   │   ├── connectionHandlers.ts # Connection queue/results and revocation
│   │   ├── accountRemovalPrivacy.ts # Disconnect-before-delete boundary
│   │   └── rpcForwarding.ts # Narrow page-discovered read-only RPC path
│   ├── ensBanner.ts         # Thin Vite entrypoint for the local-gateway identity strip
│   ├── ensBrowsing/banner/  # Content-script banner audit domain (see README.md)
│   │   ├── controller.ts    # Mount order and SPA path synchronization
│   │   ├── pageState.ts     # Restricted name/address parser and safe metadata
│   │   ├── transport.ts     # Exact outbound runtime-message contracts
│   │   ├── contentUpdates.ts # Exact background content-update push contract
│   │   ├── bookmarkActions.ts # Path-normalized bookmark behavior
│   │   ├── menuActions.ts   # Copy/history/hosted-gateway actions
│   │   ├── addressField.ts  # Closed-shadow-root plaintext field behavior
│   │   └── view.ts          # Isolated banner DOM (styles/layout split nearby)
│   ├── storageLock.ts       # Stable shared storage-lock facade
│   ├── walletResetStorage.ts # Stable wallet-reset manifest facade
│   ├── storageCachePruner.ts # Stable non-critical cache-pruner facade
│   ├── storageResultWaiter.ts # Stable durable-result waiter facade
│   ├── storage/             # Cross-domain storage primitives (see README.md)
│   │   ├── lock.ts          # Per-key in-process RMW serializer
│   │   ├── resetManifest.ts # Exact wallet-owned keys and transient prefixes
│   │   ├── cachePolicy.ts   # Pure TTL/schema/LRU prune plan
│   │   ├── cachePruner.ts   # Ordered local-storage prune effects
│   │   └── resultWaiter.ts  # Durable result listener and expiry retry handshake
│   ├── network/             # Bounded HTTP/RPC/network-config audit domain
│   │   ├── boundedHttp.ts   # Shared deadline/stream-byte response reader
│   │   ├── rpcClient.ts     # Configured-RPC URL/SSRF/bounds policy
│   │   ├── safeRpcForwarding.ts # Provider/WC read-only allowlist
│   │   ├── proxyResolver.ts # Proxy implementation lookup
│   │   ├── customNetworkValidation.ts # Custom-chain schema validation
│   │   ├── networkRepository.ts # networksInfo/chainName storage
│   │   ├── networkPolicy.ts # Pure fallback/mutation policy
│   │   ├── networkMutations.ts # Locked Settings network mutations
│   │   └── dappNetworkApproval.ts # Locked confirmed EIP-3085 mutation
│   ├── transactionValidation.ts # Dapp transaction quantity validation/normalization
│   ├── gasEstimation.ts  # Stable single-gas compatibility facade
│   ├── feeEstimation.ts  # Stable fee-tier compatibility facade
│   ├── batchGasEstimation.ts # Stable sequential-batch gas facade
│   ├── gas/              # Gas/fee estimation audit domain (see README.md)
│   │   ├── feePolicy.ts  # Priority floors, percentiles, spacing, base prediction
│   │   ├── feeRpc.ts     # feeHistory/maxPriority/legacy gasPrice fallbacks
│   │   ├── feeEstimator.ts # Fee-tier coordinator
│   │   ├── client.ts     # Cached bounded client, native price, buffered estimate
│   │   ├── singlePolicy.ts # 7702/non-standard gas policy and tier serialization
│   │   ├── singleEstimator.ts # Single-transaction orchestration
│   │   ├── batchSimulation.ts # eth_simulateV1 capability and gas results
│   │   ├── batchInjection.ts # TxSimulator state-override gas measurement
│   │   ├── batchFallback.ts # Independent estimates + dependent-call fallback
│   │   └── batchEstimator.ts # Three-tier sequential coordinator
│   ├── swapApi.ts         # Stable swap/token compatibility facade
│   ├── swap/              # Swap transport, chain reads, and cache audit domain
│   │   ├── transport.ts   # Bounded JSON and released remote-error handling
│   │   ├── quotes.ts      # Exact price/quote query contracts
│   │   ├── rpcClient.ts   # Configured bounded RPC client factory
│   │   ├── erc20.ts       # Balance/allowance reads and approval calldata
│   │   ├── permit2.ts     # Permit2 reads, clamp, expiry, and calldata
│   │   ├── tokenInfo.ts   # Native/onchain metadata plus 30-day cache
│   │   ├── tokenList.ts   # Raw upstream 24-hour token-list cache
│   │   ├── tokenListPolicy.ts # Pure pinned-token precedence
│   │   ├── tokenLogo.ts   # Per-address 30-day logo-result cache
│   │   └── tokenPrice.ts  # Proxy price plus direct CoinGecko fallback
│   ├── txSimulation.ts    # Stable asset-change simulation coordinator/facade
│   ├── simulation/        # Transaction simulation audit domain (see README.md)
│   │   ├── types.ts       # Normalized asset-change and raw simulator shapes
│   │   ├── constants.ts   # Shared gas caps and canonical infrastructure addresses
│   │   ├── approvalTypes.ts # Permission-change transport schema
│   │   ├── approvalAbis.ts # ERC-20/Permit2/nested-call decode and read ABIs
│   │   ├── approvalAttachment.ts # Shared asset-result merge/revert policy
│   │   ├── approvalIntents.ts # Bounded direct and recognized nested approval discovery
│   │   ├── approvalLogs.ts # Successful eth_simulateV1 approval-event parser
│   │   ├── approvalMetadata.ts # Token/spender display enrichment
│   │   ├── approvalProjection.ts # Persistent allowance-increase policy
│   │   ├── approvalSimulation.ts # Block-pinned two-pass approval verification
│   │   ├── stateOverrides.ts # ERC-20/Permit2 retry override construction
│   │   ├── ethSimulateClient.ts # Raw bounded block-pinned RPC runner
│   │   ├── ethSimulateLogs.ts # Pure eth_simulateV1 transfer-log parser
│   │   ├── client.ts      # Bounded RPC client cache
│   │   ├── nativeCurrency.ts # Built-in/custom native metadata
│   │   ├── portfolioPrices.ts # Reset-aware cached price map
│   │   ├── assetChangeNormalization.ts # Pure result normalization
│   │   ├── nftEnrichment.ts # NFT detection and post-state metadata
│   │   ├── tokenEnrichment.ts # Ordered token/NFT/price enrichment
│   │   ├── metadataRetry.ts # Token/NFT/native retry flow
│   │   ├── resultBuilder.ts # Raw-to-public simulation result mapping
│   │   ├── simulatorContract.ts # Canonical bytecode and ABIs
│   │   ├── erc7715Preview.ts # Narrow delegated-redemption preview
│   │   ├── singleSimulation.ts # Single access-list/eth_call orchestration
│   │   ├── batchSimulation.ts # Atomic batch simulation fallback
│   │   ├── ethSimulateBatch.ts # Bounded eth_simulateV1 path
│   │   ├── nonAtomicBatch.ts # Dual-path merge precedence
│   │   └── safeSimulation.ts # Safe-owned deltas plus exact-envelope verdict
│   ├── forceInclusion/    # L1 deposit, nonce, receipt, and split recovery domain
│   │   ├── single.ts      # Stable single-deposit export facade
│   │   ├── l1Client.ts    # L1 chain/RPC selection and progress persistence
│   │   ├── deposit.ts     # Zero-mint OptimismPortal calldata + separate L1-gas/L2-value balance estimation
│   │   ├── singleBankr.ts # Remote-signer single-deposit execution
│   │   ├── singleLocal.ts # Final-authorized sign-once local execution
│   │   ├── singleGasEstimation.ts # L2 gas estimate and conservative fallback
│   │   ├── singleOutcome.ts # Durable confirmed/ambiguous/failure outcomes
│   │   ├── recovery.ts    # Startup L1 and aggregate-bundle reconciliation
│   │   ├── batch.ts       # Stable ERC-5792 force-inclusion export facade
│   │   ├── batchBankr.ts  # Atomic remote-signer batch deposit
│   │   ├── batchLocalPreparation.ts # L2/L1 gas, nonce, and history preparation
│   │   ├── batchLocalBroadcast.ts # Ordered local sends and tail-halting policy
│   │   ├── batchLocalReceipts.ts # Recoverable L1 receipt observation
│   │   ├── batchCompletion.ts # Aggregate ERC-5792 terminal status
│   │   ├── nonceManager.ts # Pending-nonce cache and explicit reset boundaries
│   │   ├── nonceRpc.ts     # Bounded pending/latest nonce RPC lookup
│   │   ├── receiptPoller.ts # Stable receipt export facade
│   │   ├── receiptPolling.ts # Poller lifecycle, backoff, and restart resume
│   │   ├── receiptFinalizer.ts # Receipt/ambiguity/drop classification
│   │   ├── receiptHistory.ts # Terminal history and gas application
│   │   ├── receiptSideEffects.ts # 7702/7715, split, and bridge follow-up
│   │   ├── broadcastPolicy.ts # Pure ambiguous-broadcast retention/halt policy
│   │   └── splitBatchSequencer.ts # Durable one-at-a-time split execution
│   ├── bankr/               # Remote signer/agent audit domain (see README.md)
│   │   ├── client.ts        # Policy-free aggregate domain facade
│   │   ├── response.ts      # Strict bounded response/error schemas
│   │   ├── transport.ts     # Redirect/deadline/byte-bounded HTTP transport
│   │   ├── signing.ts       # Request mapping + recovered-signer proof
│   │   ├── submission.ts    # Irreversible submit + ambiguity boundary
│   │   ├── jobs.ts          # Bounded polling and cancellation
│   │   ├── credentialBinding.ts # Encrypted-credential generation tags
│   │   ├── pendingAuthorization.ts # Final signer/account/transport/tag gate
│   │   └── chat/            # Chat client, storage, and handlers (see README.md)
│   ├── avatarImageCache.ts # Stable privileged-image cache compatibility facade
│   ├── avatar/             # Remote raster image cache audit domain (see README.md)
│   │   ├── constants.ts    # Exact key, TTL/LRU, byte, redirect, and queue limits
│   │   ├── types.ts        # Exact ensAvatarImageCache entry schema
│   │   ├── policy.ts       # Public HTTPS, raster MIME, and cached-data validation
│   │   ├── bodyReader.ts   # Streaming response allocation ceiling
│   │   ├── rasterSignature.ts # Generic-binary raster signature policy
│   │   ├── scheduler.ts    # Two-wide FIFO, same-URL flight, reset abort/epoch
│   │   ├── transport.ts    # Manual redirects and credentialless fetch
│   │   ├── rasterizer.ts   # Pixel decode, 128px resize, bounded WebP output
│   │   ├── repository.ts   # Locked best-effort TTL/LRU cache authority
│   │   └── coordinator.ts  # Cache-first null-on-error orchestration
│   ├── customTokenStorage.ts # Stable custom-token storage facade
│   ├── tokenMetadata.ts    # Stable shared token metadata facade
│   ├── tokenLogoConstants.ts # Stable hardcoded-logo facade
│   ├── nftMetadata.ts      # Stable bounded NFT metadata facade
│   ├── erc20CandidatePreflight.ts # Stable asset preflight facade
│   ├── calldataAddressCandidates.ts # Stable calldata scanner facade
│   ├── tokens/             # Token metadata/discovery audit domain (see README.md)
│   │   ├── types.ts        # Custom/ERC-20/NFT/preflight contracts
│   │   ├── customTokenStorage.ts # Locked customTokens repository
│   │   ├── tokenMetadata.ts # Exact onchain/Bungee/custom source precedence
│   │   ├── tokenLogoConstants.ts # Canonical packaged logo fallbacks
│   │   ├── nftMetadataPolicy.ts # Pure URI/field/raster policy
│   │   ├── nftMetadata.ts  # Public-only manual-redirect transport
│   │   ├── calldataAddressCandidates.ts # Pure bounded ABI-word scan
│   │   └── erc20CandidatePreflight.ts # Multicall3 filter and metadata cache
│   ├── portfolio/           # Portfolio display-state audit domain (see README.md)
│   │   ├── api.ts           # Bounded provider-agnostic portfolio client
│   │   ├── responsePolicy.ts # Runtime schema and portfolio working-set ceilings
│   │   ├── tokenCatalog.ts  # Shared API/custom/recent/native merge coordinator
│   │   ├── catalogTransforms.ts # Pure metadata and visibility transforms
│   │   ├── onchainBalances.ts # Onchain balance verification via Multicall3
│   │   ├── hiddenTokens.ts  # Global hidden-token storage for Holdings
│   │   ├── recentTokens.ts  # Short-lived received-token overlay
│   │   ├── holdingsCache.ts # Best-effort Holdings first-paint cache
│   │   ├── holdingsCachePolicy.ts # Pure cache validation/LRU/byte policy
│   │   ├── snapshotStorage.ts # Per-address portfolio value snapshots
│   │   ├── snapshotRefresh.ts # Catalog → onchain → forced snapshot refresh
│   │   ├── coingeckoState.ts # Shared price cache and rate-limit state
│   │   └── coingecko.ts     # Native/ERC-20 price facade
│   ├── transferUtils.ts     # ERC20/native token transfer calldata builders
│   ├── requests/            # Durable pending-request audit domain (see README.md)
│   │   ├── pinnedRequest.ts # Account-bound tx/signature/batch factories
│   │   ├── pendingRequestResolution.ts # First-action claims, leases, reset barrier
│   │   ├── pendingRequestLifecycle.ts # Confirm-time origin/account/WC authorization
│   │   ├── pendingRequestTerminalization.ts # Remove-before-result publication
│   │   ├── pendingTxStorage.ts # Persistent transaction prompts
│   │   ├── pendingSignatureStorage.ts # Persistent signature prompts
│   │   ├── pendingBatchTxStorage.ts # Persistent ERC-5792 prompts
│   │   ├── pendingWatchAssetStorage.ts # Persistent EIP-747 prompts
│   │   ├── pendingAddChainStorage.ts # Persistent EIP-3085 prompts
│   │   ├── dappPermissionStorage.ts # Approved and pending dapp connections
│   │   ├── pendingDappRequestLifecycle.ts # Exact-origin cancellation
│   │   ├── pendingMetadataPromptLifecycle.ts # Metadata provenance and origin invalidation
│   │   ├── pendingWalletConnectLifecycle.ts # Topic termination and cancellation
│   │   └── pendingBridgeStorage.ts # In-flight bridge settlement records
│   ├── trustedWalletUiSender.ts # Exact index/onboarding runtime sender boundary
│   ├── walletConnect/       # WalletConnect relay audit domain (see README.md)
│   │   ├── client.ts        # SDK lifecycle, listeners, generation, reset cutover
│   │   ├── sessionCommands.ts # Trusted-UI list/pair/disconnect/chain commands
│   │   ├── sessionProposal.ts # Signing-account namespace approval policy
│   │   ├── requestRouter.ts # Claimed, validated session-request dispatch
│   │   ├── pendingRequests.ts # Pinned tx/signature confirmation prompts
│   │   ├── batchRequests.ts # ERC-5792 request adapters
│   │   ├── rpcRequests.ts   # Chain mutation and bounded safe-RPC adapters
│   │   ├── storage.ts       # Durable request claims/routes/terminal outbox
│   │   ├── protocol.ts      # Persist-before-relay JSON-RPC responses
│   │   ├── resultBridge.ts  # Injected-result to relay delivery bridge
│   │   ├── keepalive.ts     # Active-session relay liveness
│   │   └── reset.ts         # SDK teardown and replacement namespace rotation
│   ├── sponsoredTransfers/ # ERC-3009 sponsored-transfer audit domain (see README.md)
│   │   ├── handlers.ts     # Intake and existing-intent coordinator
│   │   ├── authorization.ts # Account-pinned signing and encryption
│   │   ├── intentStorage.ts # Encrypted recovery/ACK repository
│   │   ├── submission.ts   # Sole relayer POST and ambiguity boundary
│   │   ├── reconciliation.ts # Finalized dual-RPC authorization checks
│   │   ├── recovery.ts     # Consumed/expired history reconciliation
│   │   └── status.ts       # Trusted-UI recovery and acknowledgment
│   ├── txHistoryStorage.ts  # Stable transaction-history compatibility facade
│   ├── assetChangesExtractor.ts # Stable post-confirm enrichment facade
│   ├── history/nftTransferMetadata.ts # Confirmed NFT collection/token metadata enrichment
│   ├── receiptEnrichment.ts # Stable receipt retry/backfill facade
│   ├── history/             # Transaction history and receipt enrichment audit domain
│   │   ├── types.ts         # Released additive txHistory record shape
│   │   ├── repository.ts    # Locked newest-first storage authority
│   │   ├── maintenance.ts   # Stale processing and clear-history policy
│   │   ├── assetTransferParser.ts # Pure fungible Transfer-log decoder
│   │   ├── rpc.ts           # Bounded receipt/balance/block helpers
│   │   ├── assetChangeExtraction.ts # ERC-20/native delta assembly
│   │   ├── assetChangePersistence.ts # Recent-token and history writes
│   │   ├── receiptTransport.ts # Configured receipt and bundle projection
│   │   └── receiptEnrichment.ts # Retry and old-entry backfill policy
│   ├── bridgeApi.ts         # Stable bridge API/catalog compatibility facade
│   ├── bridgeChainsResolver.ts # Stable bridge-chain compatibility facade
│   ├── bridgeStatusPoller.ts # Stable bridge-settlement compatibility facade
│   ├── bridge/              # Bridge client/cache/status audit domain (see README.md)
│   │   ├── client.ts        # Bounded quote/status/catalog API transport
│   │   ├── catalogCache.ts  # Released 24h chain/token caches and WCHAN pin
│   │   ├── chainPolicy.ts   # Pure EVM and source/destination eligibility
│   │   ├── chainResolver.ts # Runtime configured-chain composition
│   │   ├── statusNotification.ts # Terminal copy, explorer, notification
│   │   ├── statusApplication.ts # Ordered status/history/pending transition
│   │   └── statusPolling.ts # Backoff, dedupe, resume, and registration
│   ├── clearSigningHandlers.ts # Stable descriptor/settings compatibility facade
│   ├── clearSignedMetaSnapshot.ts # Stable Activity snapshot compatibility facade
│   └── clearSigning/        # ERC-7730 descriptor/snapshot audit domain (see README.md)
│   │   ├── types.ts         # Transport, lookup, and snapshot input contracts
│   │   ├── descriptorCache.ts # Legacy cache cleanup and preference key
│   │   ├── settings.ts      # Default-on preference and disable-time purge
│   │   ├── descriptorClient.ts # Packaged and periodic registry transport
│   │   ├── deploymentExtension.ts # Pure proxy deployment binding
│   │   ├── descriptorResolver.ts # Direct then configured-RPC proxy fallback
│   │   ├── handlers.ts      # Validation/cache/resolution coordinator
│   │   ├── counterparty.ts  # Best-effort label/name enrichment
│   │   ├── assetSnapshotBuilders.ts # Approve/transfer/native summaries
│   │   ├── erc7730Snapshot.ts # Local registry and built-in summary
│   │   ├── snapshot.ts      # Summary precedence and null-on-error boundary
│   │   └── historyAttachment.ts # Fire-and-forget history patch
├── constants/
│   ├── chainRegistry.ts     # Single source of truth for all chain data
│   ├── networks.ts          # Re-exports network constants from chainRegistry
│   └── chainConfig.ts       # Re-exports chain UI config from chainRegistry
├── lib/
│   ├── privateNetworkPolicy.ts # Literal/reserved IPv4/IPv6/hostname classifier
│   ├── externalNavigation.ts # Public-HTTPS/loopback-safe external URL sanitizer
│   ├── remoteImagePolicy.ts # Public-HTTPS and raster-data URL policy
│   ├── avatarCacheClient.ts # Renderer access to sanitized reset-aware raster cache
│   └── siwe/                # EIP-4361 parser + validation shared by UI and signing handlers
├── sounds/
│   ├── customValueSound.ts  # WalletChan-owned Web Audio value-pulse synthesizer
│   ├── soundManager.ts      # Semantic cue mapping, Cuelume playback, and local preference
│   ├── useSliderValueSound.ts # Drag-aware slider sound lifecycle
│   └── useSoundsEnabled.ts  # React subscription for the global sound preference
├── pages/
│   └── Onboarding.tsx       # Full-page onboarding wizard for first-time setup
├── app/
│   ├── requestModel.ts      # Pure pending-request ordering/model
│   ├── lazyScreens.ts       # Route lazy imports and idle preloading
│   ├── hooks/               # App-owned renderer runtime boundaries
│   ├── home/                # App-owned home presentation
│   └── screens/             # Small App-owned route screens
├── components/
│   ├── README.md            # Renderer feature-domain audit map
│   ├── Activity/            # Transaction-history presentation
│   ├── BatchConfirmation/   # ERC-5792 review and decisions
│   ├── Chat/
│   │   ├── ChatView.tsx     # Main chat orchestrator (list/chat modes)
│   │   ├── ChatList.tsx     # Past conversations list
│   │   ├── ChatHeader.tsx   # Navigation and actions
│   │   ├── ChatInput.tsx    # Text input + send button
│   │   ├── MessageList.tsx  # Scrollable message container
│   │   ├── MessageBubble.tsx # Individual message display
│   │   └── ShapesLoader.tsx # Animated Bauhaus loading indicator
│   ├── ClearSigning/        # Descriptor loading and focused renderers
│   ├── Portfolio/Holdings/  # Portfolio lifecycle, transforms, and rows
│   ├── Shield/              # Fixed Shield/Unshield forms and Unshield review
│   ├── Settings/
│   │   ├── index.tsx        # Main settings page (includes clear history)
│   │   ├── Chains.tsx       # Chain RPC management
│   │   ├── AddChain.tsx     # Add new chain
│   │   ├── EditChain.tsx    # Edit existing chain
│   │   ├── RpcEndpointManager.tsx # Saved RPC selection/add/remove UI
│   │   ├── CustomNetworkDetails.tsx # Custom explorer/native metadata fields
│   │   ├── ChangePassword.tsx # Password change flow
│   │   ├── AutoLockSettings.tsx # Auto-lock timeout configuration
│   │   ├── AgentPasswordSettings.tsx # Agent password set/remove (master only)
│   │   └── SoundsSettings.tsx # Global interaction-sound preference
│   ├── TransactionConfirmation/ # Single-tx review and decision domain
│   ├── TransactionDetails/  # Activity detail modal/screen domain
│   ├── Transfer/            # Transfer preparation and intake domain
│   ├── AccountSwitcher.tsx  # Account dropdown with ENS avatars/names, seed group labels
│   ├── AccountSettingsModal.tsx # Account settings (rename, reveal key/seed, remove, change API key, refresh ENS)
│   ├── RevealPrivateKeyModal.tsx # Password-protected private key reveal
│   ├── RevealSeedPhraseModal.tsx # Password-protected seed phrase reveal (master only)
│   ├── AddAccount.tsx       # Add new account screen
│   ├── UnlockScreen.tsx     # Wallet unlock (password entry)
│   ├── PendingTxBanner.tsx  # Banner showing pending tx/signature count
│   ├── WalletConnectBanner.tsx # Home banner for active WalletConnect sessions
│   ├── WalletConnectView.tsx # Pair URI entry + connected dapp session list
│   ├── PendingTxList.tsx    # List of pending transactions and signature requests
│   ├── TxStatusList.tsx     # Re-export-only Activity compatibility facade
│   ├── TxDetailModal.tsx    # Re-export-only TransactionDetails facade
│   ├── GasEstimateDisplay.tsx # Collapsible gas fee display with editable params (PK/Seed)
│   ├── TransactionConfirmation.tsx # Re-export-only confirmation facade
│   ├── TransactionConfirmationErrorBoundary.tsx # Last-resort reject UI for malformed tx renders
│   ├── BatchTransactionConfirmation.tsx # Re-export-only batch facade
│   ├── SignatureRequestConfirmation.tsx # Signature request display for Bankr/PK/Seed signing
│   ├── Erc7715PermissionConfirmation.tsx # Re-export-only delegated-permission facade
│   ├── Erc7715PermissionEditableControls.tsx # Re-export-only permission-editor facade
│   ├── Erc7715PermissionConfirmation/ # ERC-7715 review, adjustment, and decision domain
│   ├── DelegatedPermissionsSection.tsx # Account-settings grant management/revoke section
│   ├── DelegatedPermissionGrantCard.tsx # Active grant card with copy/explorer actions
│   ├── SiweMessageDisplay.tsx # Human-readable SIWE auth review + raw message disclosure
│   ├── SiweValidationIssues.tsx # SIWE validation issue list
│   ├── TokenHoldings.tsx    # Re-export-only Portfolio/Holdings facade
│   ├── TokenTransfer.tsx    # Re-export-only Transfer facade
│   ├── NativeCalldataDecodeModal.tsx # Send-form native calldata preview (clear-signing + decoder)
│   ├── SeedPhraseSetup.tsx  # Seed phrase generate/import flow (12-word grid)
│   ├── CalldataDecoder.tsx  # Decoded/Raw tab for transaction calldata (eth.sh API)
│   ├── TypedDataDisplay.tsx # Structured typed data display for EIP-712 signatures
│   ├── HideTokenModal.tsx   # Portfolio hide-token confirmation
│   └── shared/
│       ├── AccountTypeIcons.tsx # SVG icons per account type (Robot, Key, Seed, Eye)
│       └── PrivateKeyInput.tsx  # Reusable PK import/generate input with address derivation
├── utils/
│   ├── privateKeyUtils.ts   # generatePrivateKey(), validateAndDeriveAddress()
│   ├── wei.ts               # Wei/Gwei Name Service SDK (forward/reverse .wei/.gwei resolution)
│   └── mega.ts              # MegaNames utility (.mega resolution on MegaETH chain 4326)
├── hooks/
│   ├── useChat.ts           # Chat state management hook
│   └── useEnsIdentities.ts  # ENS/Basename/WNS/GNS/Mega identity resolution + caching hook
├── lib/
│   ├── ensUtils.ts          # ENS/Basename/WNS/GNS/Mega resolution (name, avatar, forward/reverse)
│   ├── ensIdentityCache.ts  # ENS identity cache (chrome.storage.local, 6-hour TTL)
│   ├── erc7715PermissionEditing.ts # Editable ERC-7715 request guardrails
│   ├── erc7715PermissionDisplay.ts # ERC-7715 grant display formatting helpers
│   └── gasFormatUtils.ts    # Gas formatting utilities (formatEth, formatGwei, formatNumber)
├── onboarding.tsx           # React entry point for onboarding page
└── App.tsx                  # Main popup application

public/
├── onboarding.html          # HTML entry point for onboarding page
└── manifest.json            # Extension manifest
```
