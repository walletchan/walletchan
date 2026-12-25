# Session authority, restoration and agent access

### Session Caching (Wallet Lock/Unlock)

Wallet lock flow for secure credential management:

`sessionCache.ts` remains the export-only compatibility API used by handlers.
Under `chrome/session/`, `inMemoryCache.ts` owns one decrypted capability
generation, `timeoutValues.ts` owns the pure duration allowlist,
`autoLockPolicy.ts` owns timeout normalization/storage caching,
`cacheAccess.ts` owns expiry-aware selectors, and `teardown.ts` owns complete
memory/persistence clearing. `uiSurfaceLease.ts` owns exact renderer IDs and
last-close transitions. `capabilityPersistence.ts` owns the current exact,
factor-bound general/privacy key envelope and authenticated lease metadata.
`restoration.ts` owns serialized authoritative recovery, type/factor/timeout
rechecks, legacy migration, and auth-epoch invalidation. `persistence.ts`,
`passkeyPersistence.ts`, and `passkeyCredentialRecord.ts` are retained for
released password-Never/passkey envelope migration. `storage.ts` owns the
cross-browser adapter. Lower layers never import the facade or authentication
handlers.

- Decrypted API key, **private keys vault**, and password are cached in background worker memory
- **Private keys are NEVER sent to UI** - only used internally for signing
- Cache expires after the **configurable inactivity timeout** (default: 15
  minutes) begins when the last trusted wallet surface closes
- Cache cleared on browser close or extension suspend
- When locked, user must enter password before:
  - Viewing the main wallet interface
  - Confirming any pending transactions or signature requests
- Popup, side-panel, and full-page `index.html` surfaces share one presence
  lease. While any one remains mounted (including a backgrounded full-page
  tab), finite auto-lock is paused; the last close starts a fresh timeout.
- With native `storage.session`, both password and passkey sessions survive
  service-worker suspension. Master sessions restore general + verified Shield
  capability; agent sessions restore general capability only.
- Any timeout change revokes the old persisted capability rather than
  reinterpreting it. The live worker generation remains usable under the new
  setting; the next explicit password or passkey unlock establishes a new
  restorable capability with authenticated policy metadata.

#### Agent Password (Optional Secondary Password)

Users can optionally configure an **agent password** that allows AI agents to unlock the wallet for normal operations while protecting private key reveal:

New agent passwords use the same shared 8-to-256-character and
common-password rejection policy as new master passwords.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         Agent Password Architecture                          │
│                                                                             │
│  Vault Key System:                                                          │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │  Master Password → PBKDF2 → encrypts vault key → encryptedVaultKeyMaster│
│  │  Agent Password  → PBKDF2 → encrypts vault key → encryptedVaultKeyAgent │
│  │                                    ↓                                    │
│  │                              Vault Key (32-byte AES)                    │
│  │                                    ↓                                    │
│  │                    Decrypts: API key, private key vault                 │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│  Access Levels:                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │  Master Password:                                                    │   │
│  │    ✅ Unlock wallet                                                  │   │
│  │    ✅ Sign transactions                                              │   │
│  │    ✅ Sign messages                                                  │   │
│  │    ✅ Create ERC-7715 / custom EIP-7702 authority                   │   │
│  │    ✅ Reveal private keys                                            │   │
│  │    ✅ Reveal seed phrases                                            │   │
│  │    ✅ Add seed phrase / derive accounts                              │   │
│  │    ✅ Manage agent password settings                                 │   │
│  │    ✅ Change master password                                         │   │
│  │    ✅ Change Bankr API key & address                                 │   │
│  ├─────────────────────────────────────────────────────────────────────┤   │
│  │  Agent Password:                                                     │   │
│  │    ✅ Unlock wallet                                                  │   │
│  │    ✅ Sign transactions                                              │   │
│  │    ✅ Sign messages                                                  │   │
│  │    ❌ Create ERC-7715 / custom EIP-7702 authority (blocked)         │   │
│  │    ❌ Reveal private keys (blocked)                                  │   │
│  │    ❌ Reveal seed phrases (blocked)                                  │   │
│  │    ❌ Add seed phrase / derive accounts (blocked)                    │   │
│  │    ❌ Manage agent password settings (blocked)                       │   │
│  │    ❌ Change master password (blocked)                               │   │
│  │    ❌ Change Bankr API key & address (blocked)                       │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Storage Schema** (in `chrome.storage.local`):

| Key                       | Description                                                  |
| ------------------------- | ------------------------------------------------------------ |
| `encryptedVaultKeyMaster` | Vault key encrypted with master password                     |
| `encryptedVaultKeyAgent`  | Vault key encrypted with agent password (optional)           |
| `encryptedApiKeyVault`    | API key encrypted with vault key (current format)            |
| `encryptedApiKey`         | API key encrypted with password (legacy, kept for migration) |
| `agentPasswordEnabled`    | Boolean flag for UI                                          |
| `mnemonicVault`           | V1 password-encrypted phrases or V2 dedicated-key phrases + master wrapper |
| `privacyVault`            | Dedicated-key-encrypted Privacy Pools phrase + at least one master/passkey wrapper |
| `passkeyUnlock`           | V1 general-key wrapper or V2 general/mnemonic wrappers       |

**Migration**: Existing users are automatically migrated to the vault key system on first unlock with master password. The migration:

1. Generates a new 256-bit vault key
2. Encrypts vault key with master password → saved to `encryptedVaultKeyMaster`
3. Re-encrypts API key with vault key → saved to `encryptedApiKeyVault`
4. Re-encrypts all private keys with vault key → `pkVault` entries updated (v1.3.0+)
5. Keeps V1 seed phrases master-password encrypted; derived private keys in `pkVault` are migrated for routine signing. Explicit biometric setup later converts the complete V1 mnemonic vault to V2 atomically.

**Partial Migration Detection**: If the general vault-key system exists but private keys are still password-encrypted (e.g., upgraded from v1.2.0 to v1.3.0), the system automatically detects this on next master password unlock and completes the migration. Agent password unlock fails closed until migration completes. V1 mnemonics are a supported format, not a partial migration. If an interrupted older migration left only legacy `encryptedApiKey`, master-password rotation decrypts it with the old password, re-encrypts it with the unchanged general key, and clears the legacy ciphertext in the same atomic write.

**Credential Saving** (v1.3.0+): When saving/updating credentials after wallet setup:

**API Keys**:

- If `cachedVaultKey` exists → encrypt with vault key → save to `encryptedApiKeyVault`
- If no vault key and no `encryptedVaultKeyMaster` exists (pre-migration setup/legacy) → encrypt with password → save to `encryptedApiKey`
- `saveEncryptedApiKey()` refuses to write legacy `encryptedApiKey` once `encryptedVaultKeyMaster` exists, so post-migration callers must use the vault-key path
- `prepareApiKeyUpdateWithCachedPassword()` encrypts without publishing;
  account settings then commit the ciphertext and Bankr account address in one
  `chrome.storage.local.set()`, and update the in-memory API-key cache only
  after that write succeeds. A failed write therefore preserves both the old
  address and old credential. Biometric master sessions use the cached general
  vault key and refresh the API-key cache timestamp without requiring a
  plaintext password.
- Before adding or updating a Bankr account, `/wallet/sign` signs a fixed,
  harmless WalletChan challenge. WalletChan cryptographically recovers the
  signer from that signature and requires it to equal the proposed address;
  the API's self-reported `signer` field is not trusted as proof. Only one new
  Bankr account may be added because the encrypted API credential is
  wallet-wide. Existing profiles that already contain multiple Bankr rows stay
  readable, but each submission is preflight-verified against its pinned row.
- The legacy `saveApiKeyWithCachedPassword` message returns an explicit error
  and performs no mutation. Credential-only updates cannot bypass the combined
  key/address verification path.

**Private Keys**:

- If `cachedVaultKey` exists → encrypt with vault key via `encryptPrivateKeyWithVaultKey()` → save to `pkVault` with `salt: ""`
- If no vault key (legacy) → encrypt with password via `encryptPrivateKey()` → save to `pkVault` with `salt: "base64..."`
- `vault/recordCodec.ts` is the bounded released-V1 decoder. It accepts only
  version 1, at most 10,000 entries, non-empty IDs of at most 512 characters,
  12-byte IVs, bounded AES-GCM ciphertext, and either the released 16-byte
  password salt or the current empty vault-key salt. Unknown versions and
  malformed fields fail closed before decryption.
- A structurally valid V1 record with duplicate IDs remains readable so a
  profile affected by a historical read/modify/write race is not locked out.
  Add/remove/save and password/vault-key migration preparation require unique
  bounded IDs and perform zero writes for an ambiguous record. The V1 key,
  schema, ciphertext bytes, and encryption parameters are unchanged.
- Handled automatically by `addKeyToVault()` in `vault/operations.ts` and
  re-exported from `vaultCrypto.ts`; callers do
  not need a plaintext password when a biometric master session has cached the
  vault key.

**Seed Phrases**:

- V1 password-only vaults use master-password PBKDF2 + AES-256-GCM and remain readable without an eager migration.
- V2 vaults use a dedicated mnemonic key with per-group AAD. Master password and V2 passkey wrap that key independently; the agent/general vault key cannot decrypt it.
- V2 biometric master sessions may create/import/preview/derive; agent sessions remain blocked. Reveal always requires explicit master-password verification.
- `addSeedPhraseGroup` requires the trusted renderer to supply an already
  generated/entered valid phrase. Generation happens first through the
  extension-only `generateMnemonic` handler, and persistence occurs only after
  the renderer's explicit backup acknowledgement; the save handler has no
  silent-generation fallback.

**Security Invariants**:

1. Private key reveal is **always blocked** when unlocked with agent password
2. Seed phrase reveal is **always blocked** when unlocked with agent password
3. Adding seed phrases / deriving accounts is **blocked** with agent password
4. Agent password management requires the master password and proves that the
   master-wrapped general key recovers every current credential/local key before
   creating or deleting the secondary wrapper
5. Master password change requires master password (agent cannot change it)
6. Bankr API key & address change requires master password
7. Both passwords use the same auto-lock timeout
8. ERC-7715 grants and non-default/custom EIP-7702 Set operations require a
   live master session through their durable grant/raw-send boundary. Routine
   canonical-default EIP-7702 batching and all authority revocations remain
   available to agent sessions.
8. Master and agent wrapper decryption are attempted in parallel to avoid a
   password-type timing oracle
9. Changing the master password invalidates the agent and passkey wrappers; the
   user must explicitly set those secondary factors up again

#### Auto-Lock Timeout Configuration

Users can configure the auto-lock timeout via Settings → Auto-Lock:

| Option         | Value (ms) | Description                        |
| -------------- | ---------- | ---------------------------------- |
| 1 minute       | 60,000     | Quick lock for high security       |
| 5 minutes      | 300,000    | Short timeout                      |
| **15 minutes** | 900,000    | **Default**                        |
| 30 minutes     | 1,800,000  | Medium timeout                     |
| 1 hour         | 3,600,000  | Extended session                   |
| 4 hours        | 14,400,000 | Long session                       |
| Never          | 0          | Never auto-lock (manual lock only) |

**Implementation Details**:

- Setting stored in `chrome.storage.sync` with key `autoLockTimeout`
- Missing or invalid values resolve to and are initialized as 15 minutes on
  install/update. A stored `0` is preserved only as an explicit Never choice;
  absence never enables persisted-session restoration.
- Background worker caches the timeout value in memory for performance
- Storage change listener keeps cached value in sync across tabs
- When timeout is `0` ("Never"), inactivity validation always passes
- All credential getters enforce the same surface-aware inactivity lease,
  including vault/privacy/mnemonic keys and cached password type. An open
  trusted wallet surface pauses finite expiry; last close starts the timer.
  Expiry clears every capability together.
- `isWalletUnlocked()` accepts the legacy Bankr/private-key cache paths or one
  coherent, expiry-checked `{ general vault key, password type }` generation.
  This keeps view-only-only wallets unlocked after master, agent, biometric,
  and native-session hydration while rejecting either partial capability alone.
- Changes take effect immediately (no restart required) and revoke the old
  persisted envelope; the live worker session remains until its new policy
  applies or an explicit lock occurs
- **Validation**: `setAutoLockTimeout` validates against allowed values and returns `false` for invalid values

**Message Types**:

| Type                 | Description                                              |
| -------------------- | -------------------------------------------------------- |
| `getAutoLockTimeout` | Get current timeout value                                |
| `setAutoLockTimeout` | Set new timeout value (validated against allowed values) |

#### Native Session Restoration and Wallet-Surface Lease

The extension stores one split encrypted session capability in
`chrome.storage.session` to recover from MV3 service-worker restarts without
mistaking worker lifetime for user inactivity. Password and passkey sessions
use the same record and the same surface lease. Finite auto-lock is paused while
any trusted popup, side panel, or full-page wallet surface remains mounted; the
last close starts the configured inactivity countdown. Explicit Never remains
valid until manual lock, another revoking auth transition, or browser-session
storage teardown.

This restoration is enabled only when the browser provides native,
memory-backed `chrome.storage.session`. Supported Chrome and Firefox builds do.
The local-storage compatibility fallback for browsers/forks without that API
remains available for non-secret session state, but restoration is unavailable
there: persisting both recovery halves in the profile
would expose them to an offline profile copy after the browser closes. Updated
workers proactively delete fallback password artifacts written by older builds.
That cleanup also crosses browser capability upgrades: stale `__session__*`
local ciphertext/metadata is removed after native session storage appears, and
the local key half is removed only when it is not protecting a valid current
native restorable session.

**Why This Is Needed**:

Chrome MV3 service workers are frequently suspended/restarted to save resources. When this happens:

1. All in-memory state is cleared (`cachedApiKey`, `cachedVault`, `cachedVaultKey`, etc.)
2. The `suspend` event clears cached credentials
3. Without session restoration, password/passkey sessions and Shield access
   would be shortened to worker lifetime even while the wallet remained open

**How It Works**:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                     Session Restoration Architecture                         │
│                                                                             │
│  On Unlock:                                                                 │
│    1. Generate session ID: crypto.randomUUID()                              │
│    2. Encrypt exact key capabilities with a random AES-256-GCM key          │
│       - master: 32-byte general key + optional verified 32-byte privacy key │
│       - agent: exact 32-byte general key only                               │
│    3. Store in chrome.storage.session:                                      │
│       - sessionId: unique session identifier                                │
│       - sessionStartedAt: timestamp                                         │
│       - autoLockNever: outer consistency marker                            │
│       - encryptedSessionCapabilities V1                                     │
│       - passwordType: "master" or "agent"                                  │
│    4. Store the random AES key separately as local.sessionEncKey            │
│    5. AAD authenticates factor, timeout, surfaces, lease, and key identity  │
│                                                                             │
│  On Service Worker Restart (credentials lost):                              │
│    1. Handler confirms no coherent live wallet capability remains           │
│    2. Call tryRestoreSession():                                             │
│       - Require exact timeout and current password/passkey-factor binding    │
│       - Same persisted surface ID proves a continuously open renderer       │
│       - Otherwise enforce last heartbeat/close + timeout                     │
│       - Recover the bounded general and optional privacy key capability      │
│       - Call handleUnlockWallet(credential) to restore credentials          │
│       - Re-seal active lease metadata with a fresh IV                        │
│    3. Operation continues with restored credentials                         │
│                                                                             │
│  During A Live Session:                                                     │
│    1. Plaintext cached password is null by design                           │
│    2. Coherent vault-key + master-type state still means unlocked           │
│    3. tryRestoreSession() is a no-op and preserves epoch/mnemonic authority │
│                                                                             │
│  On Manual Lock:                                                            │
│    1. Wait for any earlier wallet-secret mutation to finish                 │
│    2. Set the worker restore barrier, rotate the epoch, and purge secrets   │
│    3. Remove local recovery key first, then session half independently      │
│    4. Either deletion confirms lock; neither broadcasts failure to all UIs  │
│    5. Every open UI blocks/retries; routine restore stays blocked in worker │
│                                                                             │
│  On Auto-Lock Setting Change:                                               │
│    - Any timeout change revokes the old authenticated envelope              │
│    - Live memory remains; next explicit unlock creates the replacement       │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Security Considerations**:

- New sessions persist no password. The exact general/privacy key payload is
  encrypted with a random key that is stored as a separate recovery half.
- Session envelope parsing is exact and allocation-bounded before decoding:
  `sessionEncKey` must decode to 32 bytes, the IV to 12 bytes, and the
  authenticated ciphertext is capped at 1 MiB plus the AES-GCM tag. Malformed,
  oversized, or torn records fail closed as a locked session.
- `chrome.storage.session` is cleared when the browser closes
- Session storage is not synced across devices
- Native session storage is readable by privileged extension contexts: the
  background service worker and extension-origin pages. It is hidden from
  content scripts by default. Every privileged extension page is therefore
  inside the secret-bearing trust boundary; `TRUSTED_CONTEXTS` is the default
  access level and does not narrow storage to the worker alone.
- Browsers without native `storage.session` do not persist a restorable
  password or passkey capability; a worker restart safely returns them to the
  unlock screen.
- Restoration runs through the same serialized auth-transition queue as
  manual lock and factor/password changes. A lock that arrives during restore
  executes immediately afterward and clears the restored state; a restore
  arriving after lock sees no session to recover.
- Passkey and agent-factor removal delete the local recovery-key half before
  their factor commit. If that pre-commit removal fails, the factor is not
  changed; after commit, stale session ciphertext cannot restore a password.
- Manual lock always attempts both recovery-half deletions. Either confirmed
  deletion makes the session non-restorable. If neither succeeds, the worker
  broadcasts `walletLockFailedExternal`; every open renderer purges its auth
  state, suppresses biometric auto-prompting, and stays on a blocking retry
  surface. A worker-local barrier also rejects background restoration
  until a fresh explicit password or passkey authentication succeeds.
- Manual lock shares the wallet-secret operation serializer with account and
  recovery-material mutations. It never clears a cached data key underneath a
  mutation that already linearized first.
- A fresh passkey assertion creates a passwordless master session. A missing
  `getCachedPassword()` value is therefore not evidence that the wallet is
  locked. `tryRestoreSession()` first re-reads the authoritative timeout and
  then returns success without rehydrating when one coherent, expiry-checked
  live capability generation already exists. This preserves the current auth
  epoch, the live-only V2 mnemonic key, and the current privacy key. A fresh assertion also
  upgrades a missing pre-Shield privacy vault with a purpose-separated passkey
  wrapper before the dashboard initializes its phrase. Only genuinely cold
  state consumes the persisted envelope. Cold master restore recovers the
  verified privacy capability when present, but intentionally omits the
  mnemonic key.

**Handlers with Session Restoration**:

The following message handlers may attempt centralized, expiry-checked session
restoration when their required coherent capability is not live. Passwordless
passkey sessions must not restore merely because `getCachedPassword()` is null:

| Handler                            | Purpose                                  |
| ---------------------------------- | ---------------------------------------- |
| `isWalletUnlocked`                 | Main lock state check (used by UI)       |
| `getCachedPassword`                | Check if password is cached (used by UI) |
| `getCachedApiKey`                  | Display API key in settings              |
| `submitChatPrompt`                 | Chat with Bankr AI                       |
| `saveApiKeyWithCachedPassword`     | Update API key while unlocked            |
| `saveBankrApiKeyAndAddress`        | Update Bankr API key and account address while unlocked |
| `verifyMasterPassword`             | Verify an explicitly entered master password without changing session state |
| `changePassword`                   | Rotate the master password after explicit current-password verification |
| `addBankrAccount`                  | Add new Bankr account with API key       |
| `addKeycardShellAccounts`          | Require master access before deriving and saving the selected public accounts |
| `confirmTransactionAsyncKeycardShell` | Restore the signing session before opening the transaction QR |
| `confirmSignatureRequest`          | Restore the signing session before opening a Keycard Shell message or typed data QR |
| `walletConnectAccount` | Import or reconnect an external wallet with master authorization |
| `addPrivateKeyAccount`             | Add new private key account              |
| `addSeedPhraseGroup`               | Generate/import seed phrase              |
| `deriveSeedAccount`                | Derive new account from seed phrase      |
| `revealPrivateKey`                 | Reveal private key (security-sensitive)  |
| `revealSeedPhrase`                 | Reveal seed phrase (security-sensitive)  |
| `privacyEnsureInitialized`         | Ensure the encrypted Privacy Pools phrase exists; an already-ready record returns without secret access |
| `privacyRunShieldReadinessCheck`   | Trusted diagnostic only: verify the pinned active-profile deployment, then run packaged public commitment/withdrawal fixtures; return status only; the Shield UI does not invoke it |
| `privacyRunProverSelfTest`         | Trusted-UI QA-only packaged proof self-test; returns aggregate commitment/withdrawal/total timing only |
| `privacyQuoteShield`               | Return an exact account-pinned active-chain ETH balance/fee/gas quote; no commitment, signer, or transaction is created |
| `privacyPrepareShieldReview`       | Master-authorized exact deposit intent preparation and independent decode in the background; return only a public ready summary without persistence, signing, or submission |
| `privacyPrepareShield`             | Revalidate and atomically persist an encrypted Shield operation, then queue only its trusted account-pinned normal confirmation |
| `privacyListShieldOperations`      | Return bounded public Shield/Unshield/recovery activity and aggregate private portfolio state; never note linkage |
| `privacySyncShield`                | Resume receipt recovery, advance the bounded active-pool event index, reconcile canonical encrypted lineages, then refresh ASP membership |
| `privacyPrepareUnshieldQuote`      | Master-only selection of one sufficient ready commitment plus strict signed pinned-relayer quote validation |
| `privacyExecuteUnshield`           | Recheck roots/quote/auth, locally prove and verify, persist the effect transition, then submit the exact relayer payload |
| `privacyPrepareDirectUnshield`     | Master-only direct proof preparation for an exact recipient-owned signer; simulate exact pool calldata, claim the commitment, and queue normal pinned confirmation with rollback on queue failure |
| `privacyPreviewRagequit`           | List every current ragequittable whole commitment as a bounded opaque ID/timestamp/current-original-consumed amount projection and original-account/source binding; a valid empty lookup returns an empty success collection; may materialize indexed encrypted state but creates no proof, recovery intent, claim, or pending request |
| `privacyPrepareRagequit`           | Master-only original-depositor commitment proof, encrypted recovery intent, and trusted local-wallet confirmation queue |
| `privacyPrepareRagequitBatch`      | Master-only selection of 2–8 distinct whole commitments from one original account; persist exact encrypted intents and queue one immutable atomic batch confirmation |
| `privacyNeedsBackup` | Return only whether Home should show the Shield backup reminder |
| `privacyConfirmBackup` | Record an explicit backup confirmation for the current revision and reveal ID |
| `privacyGetRecoveryStatus`         | Return non-secret Shield identity and backup status for Settings |
| `privacyRevealRecovery`            | Explicit main-password-only Shield phrase reveal to the trusted Settings document and record backup verification |
| `privacyRestoreRecovery`           | Explicit main-password-only BIP-39 restore; replacing an existing identity additionally requires its exact-revision backup marker plus both loss acknowledgements before the encrypted vault or rebuildable indexes change |
| `privacyRescanRecovery`            | Master-only bounded phrase-derived active-pool event rescan |
| `privacyGetResetRisk`              | Return only whether Shield data exists and whether its exact identity has a verified backup |
| `setAgentPassword`                 | Set agent password after live-master authorization plus explicit current-master-password recovery proof |
| `cancelTransaction`                | Cancel in-progress transaction           |
| `confirmCrossDappBatch`            | Ship the user-assembled cross-dapp batch via native Bankr/PK/SP EIP-7702 execution or its exact-call fee-token UserOperation quote. Eligible seed and private-key accounts can fund the atomic send through Gas Tank |
| `approveSafeProposal`              | Sign a reviewed Safe proposal with an eligible linked owner, including Keycard Shell |
| `executeSafeProposal`              | Submit the reviewed Safe envelope with an eligible executor. Keycard Shell pays native gas. |
| `initiateSetDelegation` / `initiateRevokeDelegation` | Queue Smart Account Set/Revoke txs; custom/non-default Set is master-only at queue and confirm/broadcast, while canonical default and revoke retain routine agent-capable signing; final storage mirror is reconciled from `eth_getCode(EOA)` after receipt |

The stable `delegationHandlers.ts`, `delegationStorage.ts`, and
`delegatedAuthorityPolicy.ts` files are compatibility facades over the
`delegation/` audit domain. Set intake validates a private-key/seed account,
captures master authority only for custom/non-default targets, resolves the
chain, and re-probes ERC-7821 before constructing a pinned type-4 self-call.
Queue persistence is serialized with the wallet-secret operation lock for
master-bound custom Set requests, stores the auth epoch with the pending
request, and only then notifies the UI. Revoke and canonical-default Set remain
agent-capable. `delegation/storage.ts` owns the unchanged nested
`customDelegates` record and linearizes each read-modify-write under the shared
`local:customDelegates` storage lock.

**Account pinning for prepared work**:

- Dapp-created pending txs and `wallet_sendCalls` batches are pinned at request creation with `accountId`, `accountAddress`, and `accountType`. Cross-dapp batch add/confirm handlers must resolve that pinned account directly; they must never fall back to the current active account when `params.from` is omitted or when the user switches accounts while the request is open.
- Internal swap/bridge confirmations capture `{ accountId, fromAddress }` when the quote is prepared. `executeSwapDirect`, `executeSwapBatch`, and `executeSwapAtomicPK` must resolve that locked account directly and reject if the stored account address differs from the lock, or if any prepared transaction's `tx.from` / `chainId` differs from the locked values.
- The in-wallet WCHAN staking screen uses the same pinned prepared-work
  boundary with staking-specific trusted-UI route aliases. Its
  `executeStakingDirect` route explicitly rejects impersonator accounts in the
  background, while `executeStakingBatch` is Bankr-only and
  `executeStakingAtomicPK` is private-key/seed-only. Ledger and Keycard Shell staking use the
  ordered direct path and rechecks account address, device ID, derivation path,
  and recovered signer before each raw broadcast.

**CRITICAL: Adding New Handlers**

When adding a message handler that consumes cached authorization, distinguish a
genuinely cold worker from a live passwordless passkey session. A passkey
session intentionally has no cached plaintext password. Never use
`getCachedPassword() === null` alone as a locked-state or restoration signal.

**Required pattern:**

```typescript
// Restore only when the coherent wallet capability generation is absent.
if (!isWalletUnlocked()) {
  // The primitive owns unified lease/timeout/factor restoration policy.
  await tryRestoreSession(handleUnlockWallet);
}

const password = getCachedPassword();
const vaultKey = getCachedVaultKey();
if (!isWalletUnlocked() || (!password && !vaultKey)) {
  sendResponse({ success: false, error: "Wallet must be unlocked" });
  return;
}

// Capture an auth epoch only after any necessary cold restoration.
const operationAuthEpoch = getAuthCeremonyEpoch();
```

Then validate the operation-specific capability: Bankr work needs an API key;
general-vault writes may use either a password or vault key; V2 seed writes need
the live mnemonic key. `tryRestoreSession()` cannot synthesize an explicit
master password and cold passkey restoration deliberately cannot restore the
mnemonic key.

**Why this matters**: Chrome MV3 service workers are frequently suspended and
restarted, so a genuinely cold handler must recover an eligible session. Rehydrating
an already-live passkey session is also unsafe: it changes the authorization
generation and replaces its richer fresh-assertion capabilities with the
narrower cold-restored capability set.

**Storage Schema** (in `chrome.storage.session`):

| Key                        | Type    | Description                          |
| -------------------------- | ------- | ------------------------------------ |
| `sessionId`                | string  | Unique session identifier            |
| `sessionStartedAt`         | number  | Timestamp when session started       |
| `autoLockNever`            | boolean | Outer Never/finite consistency marker |
| `encryptedSessionCapabilities` | object | Exact V1 AES-GCM envelope: general key plus optional master-only privacy key; AAD binds unlock method, password type, factor fingerprint, timeout, active surface IDs, lease state/activity/idle expiry, and privacy key ID. The separate 32-byte key half is `chrome.storage.local.sessionEncKey` |
| `encryptedSessionPassword` | object  | Released password-Never migration input; new unlocks never write it |
| `encryptedSessionVaultKey` | object  | Released passkey V1/V2 migration input; new unlocks never write it |

**Message Types**:

| Type                | Description                                              |
| ------------------- | -------------------------------------------------------- |
| `validateSession`   | Check if session is valid (returns { valid, sessionId }) |
| `tryRestoreSession` | Attempt to restore session (returns boolean)             |

**UI Port Heartbeat and Reconnection**:

Each main wallet document (`app/hooks/useRuntimeMessaging.ts`) creates one
renderer-memory-only random `surfaceId`. Its trusted `ui-keepalive` port must
first send `{ type: "wallet-ui-register", surfaceId }`, then sends exact
secret-free `{ type: "wallet-ui-keepalive", surfaceId }` pulses every 20
seconds. Chrome 114+ no longer counts an opened-but-silent port as worker
activity. The background rejects malformed, duplicate, or changing IDs and
tracks presence by ID, not a raw connection count. Onboarding uses a separate
`onboarding-keepalive` worker-only pulse and never holds an authentication
lease.

While at least one registered wallet surface is present, finite inactivity
expiry is paused. Every heartbeat re-seals active lease metadata with a fresh
AES-GCM IV; the last disconnect seals `idleExpiresAt = now + timeout`. If a
disconnect is missed during worker suspension, the last authenticated
heartbeat is the conservative inactivity start. On restart, only the same
persisted `surfaceId` can prove continuous presence past the timeout. A new ID
must still be inside the inactivity window and cannot revive an expired
session.

When the service worker restarts unexpectedly:

1. The port disconnects
2. `onDisconnect` listener detects this
3. After 100ms delay, `establishKeepalivePort()` reconnects
4. The document re-registers its unchanged renderer-memory `surfaceId`
5. Background acknowledgement precedes lock-state restoration and heartbeat

Registration validates the previous lease before recording new presence. A
newly opened side panel after expiry routes to unlock; it cannot create a fresh
deadline. Manual lock/reset/factor changes remain immediate even with open
surfaces because they clear memory and revoke the split capability through the
serialized auth-transition queue.

**See**: `src/app/hooks/useRuntimeMessaging.ts` and
`src/app/uiKeepalive.ts` for heartbeat/reconnection behavior, and
`src/chrome/background/lifecycle/trustedUiPorts.ts` for exact trusted-sender and
pulse-shape enforcement.

#### Password Caching for API Key Changes

When changing the API key while the wallet is unlocked:

- Uses the **cached password** to encrypt the new API key
- No need to re-enter password if session is active
- If cache expires, prompts for "Current Password" with message "Session expired"
- Existing API key is **pre-filled** in the form (decrypted from cache)

#### Password Change Flow

When changing the wallet password (Settings → Change Password):

- **Explicit current password required**: A biometric session proves possession of
  the vault key but does not contain the plaintext master password. The user must
  enter the current master password before rotation.
- **Two-step verification**: `verifyMasterPassword` advances the Settings UI,
  while `changePassword` independently re-verifies the same password inside the
  serialized mutation. The first check is never treated as authorization for the
  second step.
- **Agent sessions are blocked in the background**: The guard restores a persisted
  "Never" session first, so a service-worker restart cannot turn an agent session
  into an untyped session that bypasses the restriction.
- **Shared new-password policy**: The replacement must be 8 to 256 characters
  and must not match the common-password denylist. Existing shorter passwords
  remain valid only as the current-password proof so legacy wallets stay accessible.
- **Cache cleared**: After password change, user must unlock with new password
- Password handling stays entirely in background worker (never exposed to UI)

**With Vault Key System** (current) — atomic write pattern:

1. Decrypt the master vault-key wrapper with the explicitly entered current password.
   Require the result to be a 32-byte key that recovers the current non-empty
   Bankr credential and every `pkVault` entry, with every local key reproducing
   its account address. Abort without writes on malformed/missing/mismatched data.
2. If a V2 mnemonic vault exists, unwrap its mnemonic key through the current
   master wrapper, validate every BIP39 phrase and seed-group record, and
   re-derive every seed-account address. Abort without writes on any mismatch.
3. Compute the new general vault-key wrapper and either a new V2 mnemonic-key
   master wrapper (ciphertext entries unchanged) or replacement V1 phrase
   ciphertext (all in memory)
4. If a partial migration left `encryptedApiKey` without
   `encryptedApiKeyVault`, migrate the credential to the unchanged general key
   and clear the legacy ciphertext in the final atomic write. If `pkVault`
   contains legacy password-encrypted entries from a partial migration, migrate
   only those entries to the vault key in memory; existing vault-key entries
   are preserved byte-for-byte
5. Decrypt and byte-compare the prepared master wrapper before any storage
   write, so a verification failure cannot be reported after rotation commits
6. **Single atomic `chrome.storage.local.set()`** writes all changed encrypted data
   and clears the agent/passkey wrappers together
7. **Capability-encrypted data stays unchanged**:
   - API key (in `encryptedApiKeyVault`) unchanged
   - Private keys (in `pkVault` with `salt: ""`) unchanged
   - V2 seed-phrase ciphertext unchanged; only `masterWrappedKey` changes
8. **Secondary factors are cleared** - `encryptedVaultKeyAgent` and
   `passkeyUnlock` must be set up again after the master password changes
9. In-memory credentials and the restorable session record are cleared, and all
   open extension surfaces are told to route to unlock

**Why atomic**: If any re-encryption step fails (OOM, crypto error), no storage writes happen. Without atomicity, the vault key could be updated to the new password while legacy entries remain encrypted with the old password, making data inaccessible.

**Note (v1.3.0+)**: After migration, `pkVault` entries are encrypted with the
general vault key (`salt: ""`). V1 `mnemonicVault` phrases are re-encrypted on
password changes; V2 phrase ciphertext stays under its dedicated mnemonic key
and only the master wrapper is rotated.

**Legacy System** (pre-vault key migration):

1. Decrypt API key, private-key vault, and mnemonic vault with old password
2. Re-encrypt all present legacy secrets with new password in memory
3. Persist `encryptedApiKey`, `pkVault`, and `mnemonicVault` together in one `chrome.storage.local.set()` call
