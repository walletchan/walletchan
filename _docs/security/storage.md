# Durable and session state

## Storage Keys Reference

### chrome.storage.local (encrypted secrets)

| Key                        | Contains Secrets | Description                                             |
| -------------------------- | ---------------- | ------------------------------------------------------- |
| `encryptedApiKeyVault`     | Yes (encrypted)  | API key encrypted with vault key                        |
| `encryptedApiKey`          | Yes (encrypted)  | Legacy API key encrypted with password                  |
| `encryptedVaultKeyMaster`  | Yes (encrypted)  | Vault key encrypted with master password                |
| `encryptedVaultKeyAgent`   | Yes (encrypted)  | Vault key encrypted with agent password                 |
| `sessionEncKey`            | Yes (random key half) | AES key for the native unified password/passkey capability (and released-envelope migration). The matching ciphertext is memory-backed in `chrome.storage.session`; fallback browsers never persist either secret half. |
| `passkeyUnlock`            | Yes (encrypted)  | V1 general-key wrapper or V2 purpose-separated general/mnemonic key wrappers |
| `pkVault`                  | Yes (encrypted)  | Private key vault with encrypted entries                |
| `agentPasswordEnabled`     | No               | Boolean flag                                            |
| `mnemonicVault`            | Yes (encrypted)  | V2 dedicated-key-encrypted phrases + master wrapper, or V1 PBKDF2-encrypted phrases |
| `privacyVault`             | Yes (encrypted)  | Exact V1 dedicated-key-encrypted Privacy Pools phrase, authenticated key check, and at least one master/purpose-separated passkey wrapper; a pre-Shield biometric compatibility scaffold may be passkey-only until later main-password rewrap |
| `privacyRecoveryBackup` | No | V3 stores the key ID, vault revision, verification time, random reveal ID and confirmation flag. Reveal alone keeps the Home reminder pending. Explicit confirmation or restore confirms backup. V1 and V2 remain readable and carry no explicit backup confirmation. Only revision-bound markers can authorize replacement. |
| `walletHomeModeV1`         | No               | Local presentation choice, exactly `public` or `private`; malformed/missing values resolve to public. It grants no provider, account, privacy, or signing authority. |
| `seedGroups`               | No               | Seed group metadata (names, counts)                     |
| `accounts`                 | No               | Account metadata (addresses, names, types)              |
| `tabAccounts`              | No               | Device-local tab-to-account preferences; migrated from the read-only legacy sync value |
| `tabAccounts` | No | Device-local tab-to-account-ID selections; copy-once migration from the legacy sync map, no signing authority. |
| `ledgerDevices`            | No               | Public Ledger label/model metadata keyed by the canonical public address at `m/44'/60'/0'/0/0`; no transport secret or private key |
| `trezorDevices`            | No               | Public Trezor label/model metadata keyed by the canonical public address at `m/44'/60'/0'/0/0`; no transport/session identifier, PIN, passphrase, or private key |
| `explorerAddressLabelsEnabled` | No | Default-on device-local preference to show names on allowlisted explorers, including while locked. Page scripts can detect matches and probe candidate addresses. |
| `addressContacts`          | No               | Local-only user labels for public EVM addresses         |
| `ensIdentityCache`         | No               | Six-hour public name/avatar cache keyed by `chainId:lowercaseAddress`; legacy address-only entries are ignored. `needsAvatar` hints require forward verification before display |
| `networkRpcUrls`           | No               | Bounded Settings-only RPC history keyed by chain ID, including optional display names and an exact per-endpoint `allowImpersonatedTransactions` developer flag. It never changes runtime routing until the selected endpoint is validated and promoted to `networksInfo[*].rpcUrl` through the service worker. |
| `onboardingInitialization` | No               | Temporary `{ version, id, startedAt }` transaction marker for one fresh-wallet setup. Missing is normal; unmarked authoritative key/account state fails closed, disposable residue is cleared before begin, and complete wallets cannot be rolled back because marker cleanup failed. |
| `pendingTxRequests`        | No               | Pending transaction queue                               |
| `pendingSignatureRequests` | No               | Pending signature queue                                 |
| `pendingBatchTxRequests`   | No               | Pending ERC-5792 queue. A newly pinned row may briefly carry non-actionable `intakeStatus: "validating"`; signing and call mutation fail closed until intake removes it, while terminal rejection may remove it safely. |
| `pendingUserOperations`    | No               | Bounded transaction/batch/cross-dapp/Safe ERC-4337 recovery records containing only request family/id, UserOperation hash, public sender, chain, timestamp, and—for cross-dapp recovery—a bounded deduplicated list of public transaction/bundle result IDs. No calldata, signature, authorization, paymaster data, credentials, or keys are persisted. Reset clears the key. |
| `safeProposals`            | No               | Bounded validated Safe proposals, local notes, confirmations, public routes, and execution evidence. Token-funded pending execution may add only the deterministic UserOperation hash plus public executor/fee-token metadata; it never stores the UserOperation signature, authorization, quote, paymaster data, private key, or password. |
| `pendingErc7715PermissionRequests` | No        | Pending ERC-7715 delegated-permission prompts pinned to account/origin/chain. Contains requested public authority scope, not private keys. |
| `erc7715PermissionGrants`  | No               | ERC-7715 grant records with returned context and signed ERC-7710 delegation. This is reusable public authority material and must stay origin/account/chain scoped in all listing UI/API paths. |
| `dappPermissions`         | No               | Exact-origin grants list approved account IDs in order, with the site’s primary account first. Chrome-attested origin is authoritative; title/favicon are untrusted display metadata. |
| `pendingDappConnectionRequests` | No          | Short-lived top-level `eth_requestAccounts` confirmations. Contains origin/tab/frame and public site metadata only; results use `dappConnectionResult:{id}`. |
| `walletConnectSignerFlights` | No | Interrupted signer request IDs, account IDs, worker generation and timestamp. Cleared on wallet reset. |
| `walletConnectPendingRequests` | No           | Bounded WalletConnect request claims/routes plus committed terminal JSON-RPC response metadata (`internal id → session topic/request id`). Never contains private keys, seed phrases, vault keys, or passwords. |
| `walletConnectChainId`    | No               | WalletConnect-specific active chain ID |
| `walletConnectStorageNamespace` | No          | WalletConnect SDK identity epoch. Reset rotates and retains it so a replacement wallet cannot reopen the previous SDK store. |
| `sponsoredTransferIntents` | Yes (encrypted payload) | Bounded ERC-3009 recovery records. The exact signed authorization/nonce is encrypted by the general vault key; unresolved and unacknowledged terminal records survive local-clock expiry until finalized Base state or trusted-UI acknowledgment resolves them. |
| `crossDappBatch`           | No               | User-assembled cross-dapp batch (Bankr or PK/SP EIP-7702). Single batch, locked to first entry's pinned account, `from`, and `chainId`. The original pending entries are removed when added; the dapp promises stay open until ship/reject and are resolved via `txResult:{txId}` or `bundleStatuses` fan-out. |
| `txResult:{txId}`          | No               | Transient tx result (written on confirm/reject, read+deleted by content script) |
| `sigResult:{sigId}`        | No               | Transient sig result (written on confirm/reject, read+deleted by content script) |
| `erc7715PermissionResult:{id}` | No           | Transient ERC-7715 approval result, read+deleted by the waiting injected content script or used by the WalletConnect result bridge |
| `rpcResult:{id}`           | No               | Transient RPC result (written after RPC call, read+deleted by content script)    |
| `txHistory`                | No               | Legacy completed transaction array, read only as an IndexedDB migration source and removed after successful compact import. Exact-bound Shield rows may retain only the bounded public lifecycle projection; public-exit and receiver-paid markers contain no commitment, label, derivation index, note, proof, calldata, or recovery material. |
| `historyNftMetadataCache`  | No               | Best-effort 24-hour NFT display cache (500 entries/10 MiB). Never stores token URI; only public bounded fields and policy-approved HTTPS image URLs persist. |
| `chatHistory`              | No               | Chat conversation history                               |
| `hiddenPortfolioTokens`    | No               | Global list of ERC-20 token keys the user hid from portfolio totals. Contains public token metadata only. |
| `portfolioBundleBalancesV1` | No | Local public holdings and DeFi positions by address, reusable for six hours. Limited to 32 entries and 4 MiB. Wallet reset removes the cache. |
| `portfolioBundlesV1` | No | Local names, public address groupings, latest member ranking and aggregate USD history with the same 400-day retention as individual portfolios. Reset removes them. Only individual addresses go to the portfolio API. |
| `portfolioSnapshotsV2`     | No               | Aggregate USD portfolio chart points keyed by public wallet address, with one-hour deduplication and eight days of detail, then daily UTC closes and gap openings through 400 days on write. Legacy `portfolioSnapshots` data is purge-only because it may contain unrecoverable Tempo sentinel totals. |
| `portfolioHoldingsCache`   | No               | Best-effort reset-aware Holdings display snapshot (`tokens`, DeFi rows, totals, omitted-value metadata, public token metadata, and RPC issue chain IDs). Optional and pruned; contains no credentials or signing material. V3 invalidates older unbounded entries and enforces four entries, 4 MiB total, and 1,000 tokens per snapshot; legacy DOM-localStorage mirrors are purged and never read. |
| `ensAvatarImageCache`      | No               | Best-effort reset-aware cache containing only validated background-decoded/re-encoded raster data URLs plus timing/size metadata; original remote image bytes are not stored. Reset/onboarding invalidates in-flight old-wallet writes. |
| `pinnedNetworkIds` | No | Device-local Send and Swap picker ordering. Pins never add networks, enable chains, or change signing eligibility. |
| `soundsEnabled`           | No               | Browser-local global interaction-sound preference. Missing values default to enabled; it does not affect authentication or signing behavior. |
| `cs:enabled`               | No               | Clear-signing lookup and update preference             |
| `cs:desc:{chainId}:{address}:{kind}:{selector\|format}` | No | Legacy public cache, ignored by local resolution |

### chrome.storage.session (session-scoped, cleared on browser close)

| Key                        | Contains Secrets | Description                                                      |
| -------------------------- | ---------------- | ---------------------------------------------------------------- |
| `lastChartSuggestion` | No | One public token suggestion keyed by a digest of the chart and network context. Display only until live verification. |
| `encryptedSessionCapabilities` | Yes (encrypted) | Current exact V1 payload: 32-byte general key plus optional verified 32-byte privacy key for master sessions. AES-GCM AAD binds session ID, password/passkey method, master/agent type, current factor fingerprint, timeout, lease state, bounded surface IDs, last activity/idle expiry, and privacy key ID. It never contains a password, PRF output, API/private/seed key, mnemonic key/phrase, or privacy recovery phrase. |
| `encryptedSessionPassword` | Yes (encrypted)  | Released password-Never migration input only; current unlocks never write it. |
| `encryptedSessionVaultKey` | Yes (encrypted)  | Released passkey V1/V2 general-key migration input only; current unlocks never write it. |
| `sessionCredentialKind`    | No               | Released-envelope discriminator used only by migration. |
| `pendingTransactionNotes` | No | Local review text, up to 2,000 characters per request. The trusted UI can edit history notes. Exports include them. |
| `sessionId`                | No               | Session identifier (UUID)                                        |
| `sessionStartedAt`         | No               | Session timestamp (milliseconds since epoch)                     |
| `autoLockNever`            | No               | Outer consistency marker; authenticated passkey timing remains authoritative |
| `passwordType`             | No               | `"master" \| "agent"` - which password was used to unlock. Restored to maintain agent password access control guards after service worker restart (v1.3.0+) |
| `privacyPortfolioViewV1`   | No signing secret | Deployment-bound, strictly validated aggregate ready/pending/recoverable balances and at most 193 already-released USD chart points. It intentionally survives automatic auth expiry for read-only Private mode, but explicit lock/reset/recovery replacement and browser shutdown clear it. It contains no commitments, note linkage, depositor, proof, key, phrase, or signing authority. |

### chrome.storage.sync (synced, no secrets)

| Key                                                    | Description                          |
| ------------------------------------------------------ | ------------------------------------ |
| `address`                                              | Current wallet address               |
| `displayAddress`                                       | Display-friendly address             |
| `chainName`                                            | Shared saved chain context; initializes already-connected injected providers; unconnected pages use mainnet, not a wallet-wide network selector |
| `networksInfo`                                         | Runtime active RPC plus hidden/custom metadata; service-worker-owned mutations |
| `activeAccountId`                                      | Active account ID                    |
| `autoLockTimeout`                                      | Auto-lock timeout (ms)               |
| `tabAccounts` | Legacy read-only migration source; current overrides are device-local |
| `sidePanelMode` / `isArcBrowser`                       | Active UI windowing settings         |
| `sidePanelVerified`                                    | Released legacy field; retained/reset for compatibility but not read by runtime windowing |
| `hidePortfolioValue`                                   | Boolean - hide/show token USD values |
| `unifyPortfolioBalances`                               | Non-secret boolean display preference; missing or malformed values default to unified balances |
| `followDappNetwork`                                    | Non-secret boolean display preference; missing or malformed values default to following the active dapp network |
| `chartSwapSuggestions` | Non-secret preference. Exact `false` disables the chart tab lookup and token reads. No chart URL or dismissal is persisted. |
| `explorerEnhancementsEnabled`                          | Non-secret block-explorer presentation preference; only exact `false` disables injection, explorer resolution, iframe creation, and its public transaction RPC work |

### IndexedDB (extension-origin, wallet-scoped)

| Database / store | Contains Secrets | Description |
| --- | --- | --- |
| Active operations DB (`walletchan-privacy-v1` Sepolia / `walletchan-privacy-mainnet-v1` mainnet) | Yes (encrypted) | At most 100 exact Shield lifecycle records plus the atomic `nextDepositIndex`. Public summaries contain account/amount/fee/route/state data; deposit index, precommitment, and calldata use fresh-IV AES-GCM under the privacy key with full-summary/key-ID AAD. The unique request-ID index is the sole retry identity; the non-unique account/amount index is correlation metadata and cannot block a fresh request. A pre-effect wallet rejection is marked before pending-request removal, then its encrypted record is deleted without rewinding the derivation cursor; startup performs the same ordered cleanup for rejected rows left by older or interrupted builds. |
| Active commitments DB (`walletchan-privacy-commitments-*-v1`) | Yes (encrypted) | Current commitment hash/value lineage, depositor recovery dependency, status, and derivation indexes with revision-bound AAD. Only aggregate balances leave the background. |
| Active withdrawals DB (`walletchan-privacy-withdrawals-*-v1`) | Yes (encrypted) | At most 256 restart-safe Unshield intents; commitment linkage, expected nullifier/replacement, signed quote, and relayer payload remain encrypted. |
| Active ragequits DB (`walletchan-privacy-ragequits-*-v1`) | Yes (encrypted) | At most 256 original-depositor public-recovery intents and proof calldata; optional same-account batch IDs are public AAD-bound routing metadata. Renderer receives only bounded public recovery activity, with user-rejected prompts omitted after their claims are safely released. |
| Active portfolio DB (`walletchan-privacy-portfolio-*-v1`) | Yes (encrypted) | At most 193 eight-day private balance/price/USD points. Values use fresh-IV AES-GCM under the dedicated privacy key with record/key/timestamp-bound AAD; only identifiers and creation time remain public metadata. |
| Active events DB (`walletchan-privacy-events-*-v1`) | No | Disposable bounded public Deposited/Withdrawn/Ragequit logs plus an active-profile checkpoint; rebuilt from the pinned pool and never treated as note authority without local derivation checks. |

The `*-mainnet-v1` spellings are exact mainnet names; Sepolia retains the
released names without an inserted profile token. Reset and recovery
replacement delete both profiles' encrypted databases so inactive-profile
secrets cannot survive wallet replacement.

---

## Deferred onboarding backup

`createOnboardingSeedAccount` and `confirmSeedBackup` are exact wallet-UI-only
messages in the exhaustive audience policy, never forwarded by the content
bridge. Fresh creation binds to `onboardingInitialization`, checks ownership
again inside the wallet-secret operation lock, rejects nonempty accounts, and
uses the existing master-only mnemonic persistence/encryption path. The initial
seed-group write includes non-secret `backupPending: true`; encrypted recovery
and the derived key remain present before structural completion. No plaintext
phrase or private key is returned to onboarding or stored in synced metadata.
Failures preserve the existing marker-owned compensation and complete-wallet
recovery rules. Imports and Settings generation retain their existing backup
behavior.

The seed-creation transport does not hold the auth-transition queue while
resolving mnemonic authorization, because cold-session restoration enters that
same queue. Mutation serialization remains in the wallet-secret operation lock,
with live master/auth-epoch and initialization-owner checks before persistence.
Router regressions cover cold, expired, locked and agent sessions, fail-closed
creation, subsequent master unlock, creation and manual lock, and a manual lock
that invalidates authorization during an in-flight mnemonic read.

The home reminder reads public group metadata only. Its destination reuses
explicit master-password-gated `revealSeedPhrase`; agent sessions remain blocked.
The saved-words acknowledgment plus Finish backup sends `confirmed: true` for
one exact group. The background requires live master authority, rechecks its
epoch at the group write, and removes only `backupPending`; it grants no signing
or reveal capability. Failed writes leave the reminder pending. The reveal UI
ignores responses after unmount or a wallet-lock event and clears its plaintext
state on lock. Copying/showing alone never marks a backup complete.
