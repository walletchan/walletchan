# Encrypted storage, vault keys and passkeys

## Sensitive Data Encryption

Both the Bankr API key and private keys are encrypted using AES-256-GCM with PBKDF2 key derivation.

The stable `src/chrome/crypto.ts` and `cryptoUtils.ts` facades expose the
focused `src/chrome/cryptography/` implementation: bounded persisted-field
codecs, fixed PBKDF2 policy, legacy password ciphertext, 32-byte vault-key
wrapping/direct encryption, and vault-first Bankr credential lookup are
separate review boundaries. Private-key entry encryption remains behind the
stable `src/chrome/vaultCrypto.ts` facade over
`src/chrome/vault/entryCrypto.ts`, `repository.ts`, and `operations.ts`:

### Legacy System (Pre-Vault Key)

```
User Password
      │
      ▼
PBKDF2 (600,000 iterations, random salt)
      │
      ▼
AES-256-GCM Key
      │
      ▼
Encrypt Sensitive Data (random IV)
      │
      ▼
Store in chrome.storage.local:
{
  encryptedApiKey: { ... },    // API key encrypted with password
  encryptedVault: { ... },      // Private keys encrypted with password
}
```

### Vault Key System (Current)

After migration, the vault key system is used for better multi-password support:

```
Master/Agent Password
      │
      ▼
PBKDF2 (600,000 iterations)
      │
      ▼
Decrypt Vault Key from encryptedVaultKeyMaster or encryptedVaultKeyAgent
      │
      ▼
Vault Key (32-byte AES)
      │
      ▼
Decrypt Sensitive Data:
{
  encryptedVaultKeyMaster: { ... },  // Vault key encrypted with master password
  encryptedVaultKeyAgent: { ... },   // Vault key encrypted with agent password (optional)
  encryptedApiKeyVault: { ... },     // API key encrypted with vault key
  pkVault: {                         // Private keys encrypted with vault key
    entries: [
      { id: "...", keystore: { ciphertext, iv, salt: "" } }  // salt="" indicates vault-key encryption
    ]
  },
  accounts: [...]                    // Account metadata (no sensitive data)
}
```

**Migration Process**:

1. On first unlock with master password after v1.3.0+, vault key system is created
2. API key is re-encrypted with vault key → saved to `encryptedApiKeyVault`
3. All private keys are re-encrypted with vault key → `pkVault` entries updated with `salt: ""`
4. Agent password can decrypt the general vault key → that key decrypts the API key and routine-signing private keys
5. Master and agent passwords can both perform routine signing, while account/secret mutations, recovery-phrase access, factor management, and master-password rotation remain master-only

**Storage Format Detection**:

- `salt === ""` in keystore → vault-key encrypted (current format)
- `salt !== ""` in keystore → password encrypted (legacy format, backward compatible)

**IMPORTANT**: When saving credentials after vault key migration:

- API keys: Use `encryptedApiKeyVault` (encrypted with vault key), NOT `encryptedApiKey`
- Private keys: Use vault-key encryption via `encryptPrivateKeyWithVaultKey()`, NOT password encryption
- The system automatically detects which format is in use and saves to the correct location

**Security Note**: Private keys are decrypted only in the service worker for
normal signing. An explicit reveal action may return one key to the exact
trusted WalletChan UI only after fresh master-password verification; keys are
never exposed to content scripts, inpage scripts, webpages, or unrelated
extension documents. See [PK_ACCOUNTS.md](../PK_ACCOUNTS.md) for detailed
security architecture.

### Passkey/Biometric Unlock

On supported devices, the password step defaults biometric unlock to on
for both new and imported wallets. Enrollment runs after account setup
commits. If the prompt is cancelled or setup fails, the wallet stays ready
with password access and the user can retry in Settings.

Passkey unlock is an optional local wrapper around wallet key capabilities:

```
WebAuthn PRF output
      ├─ HKDF("vault") ─────→ unwrap general vault key
      ├─ HKDF("mnemonic") ─→ unwrap dedicated mnemonic key (V2 only)
      └─ HKDF("privacy") ──→ unwrap dedicated privacy key (when present)
                                      │
                                      ▼
                         Hydrate normal master session caches
```

- Chrome + platform authenticator + WebAuthn PRF are required. WebAuthn omits
  explicit `rp.id` / `rpId`, so Chrome uses the extension origin as the
  relying party and native prompts show `chrome-extension://...`.
- V1 records wrap only the general vault key. They existed only in
  unreleased/local development builds, not any published extension version.
  The compatibility decoder avoids stranding those local profiles and retains
  routine signing, but Add Account deliberately blocks every new local-account
  path until biometric unlock is removed and re-enabled as V2 with the master
  password.
- V2 records use purpose-separated HKDF subkeys to wrap both the general vault
  key and a dedicated mnemonic key. Setup also creates/converts the matching V2
  `mnemonicVault` in the same `chrome.storage.local.set()` call; neither half can
  commit without the other.
- Successful setup also creates or updates `privacyVault` in the same atomic
  commit. Its independent privacy key gets a master wrapper plus a
  purpose-separated passkey wrapper; the Privacy Pools phrase itself remains
  absent until first eligible Private-mode entry.
- A successful assertion from a factor that predates `privacyVault` creates an
  empty passkey-only scaffold under the wallet-secret lock. It is cached only
  in that fresh master session, so Private-mode initialization can generate the phrase
  without a main-password prompt. Agent sessions never receive this key.
- New V2 mnemonic vaults include an authenticated key check. This proves that
  the independently master-wrapped and passkey-wrapped mnemonic keys match even
  before the first phrase is stored. Populated early V2 records without the
  check remain readable by authenticating their existing entries; an empty
  early V2 passkey record requires an explicit master-password upgrade before
  biometric seed access. `getPasskeyUnlockStatus.mnemonicCapable` reports this
  stored-record distinction, while `mnemonicSessionReady` reports whether the
  current in-memory authorization generation actually holds the matching key.
  Settings offers the upgrade instead of claiming full access.
  Settings → Add Account uses the same status to hide private-key and seed
  create/import/derive controls before any secret enters renderer state; a
  signing-only legacy biometric session instead links directly to Biometric
  Unlock settings for master-password reconfiguration.
- `passkeyUnlock` lives only in `chrome.storage.local`; it is not synced.
- Passkey unlock sets `passwordType` to `"master"` but does not cache or store the master password.
- Passkey setup stores the local wrapper only after backend master-session
  validation and hydration succeed.
- Passkey creation requests the wrapping PRF output during the user-verifying
  registration ceremony and uses it directly when the authenticator returns
  it, avoiding a second biometric prompt. Authenticators that omit
  creation-time PRF results fall back to one assertion to obtain the output.
- Passkey unlock re-reads the authoritative configured `autoLockTimeout`
  before hydration and again before committing success. With native
  `storage.session`, password and passkey unlocks write the same encrypted V1
  session capability: the exact 32-byte general vault key plus, for a master
  session with Shield configured, the exact verified 32-byte privacy key.
  Agent sessions contain only the general key. A fresh AES-GCM key is split
  between the memory-backed session ciphertext and `local.sessionEncKey`; AAD
  binds the ciphertext to session/factor/password type, timeout, surface lease,
  activity/idle timing, and privacy-key identity. No password, PRF output,
  Bankr API key, private/derived key, seed phrase, mnemonic key, or privacy
  recovery phrase is persisted. Released password-Never and passkey V1/V2
  envelopes remain read-only migration inputs.
- After MV3 service-worker suspension, the restored capability rehydrates
  Bankr/private-key/already-derived seed signing and matching Shield access
  without another prompt. V2 mnemonic-decryption authority is intentionally
  not restored, so seed creation/import/derive and phrase recovery require a
  fresh V2 assertion or explicit master-password path. Browser close, manual
  lock, factor removal, password rotation, reset, malformed state, factor
  replacement, inactivity expiry, or any timeout change revokes/fails the
  capability closed. Browsers without native `storage.session` retain only
  non-secret metadata and cannot cold-restore either finite or Never sessions.
- Add Account checks `mnemonicSessionReady` before entering seed setup, before
  generating/importing, before opening an existing-group address picker, and
  again before persistence. When a cold-restored V2 session lacks the live-only
  key, the renderer runs the same WebAuthn PRF assertion and `unlockWithPasskey`
  hydration used by the unlock screen, then proceeds only after refreshed
  status proves the mnemonic key is live. Cancelling leaves all staged input in
  the current trusted renderer and performs no background mutation.
- Normal transaction/signature confirmations use the hydrated API key/private-key vault caches.
- Master-authorized vault mutations that only need the vault key work after
  biometric unlock without a cached plaintext password. This includes adding
  private-key accounts and adding/updating Bankr API credentials. UI preflights
  must check `isWalletUnlocked`, not `getCachedPassword`, for these operations.
- V2 mnemonic ciphertext is encrypted by the cached mnemonic key, so a V2
  biometric master session can create/import/preview/derive without caching the
  plaintext master password. V1 password-only vaults continue using the cached
  master password. Seed-phrase accounts sign through derived keys in `pkVault`.
- Recovery-phrase reveal always requires explicit master-password verification,
  even when a V2 mnemonic key is cached.
- Key/phrase reveal captures the auth epoch before that verification and uses
  `secretRevealHandlers.ts` to hold the wallet-secret operation lock through
  the final master-session check, decryption, and response invocation. A lock,
  password/factor mutation, or reset that linearizes first cannot receive a
  stale plaintext response afterward.
- Explicit master-password verification proves the unwrapped general key
  against every current Bankr/private/derived key and proves V2 mnemonic
  recovery. Merely decrypting a syntactically valid but unrelated replacement
  wrapper cannot authorize revealing a key already cached by biometrics.
- Secret reveal, master password changes, and passkey removal still require explicit master password verification.
- Master password change and passkey removal first prove that the general
  master wrapper recovers the Bankr credential plus every private/derived key
  with its correct account address. They also prove that the V2 mnemonic master
  wrapper decrypts every valid phrase and reproduces every seed account. A
  corrupt or mismatched-but-decryptable wrapper fails closed and preserves the
  passkey. A valid password change rewraps the dedicated mnemonic key and clears
  the passkey; reset clears all wallet material.
- Passkey and agent-factor removal revoke `local.sessionEncKey` after every
  recovery/epoch proof but before deleting the factor. A failed revocation
  leaves the factor intact. After the factor commit, in-memory authority is
  cleared synchronously; remaining native-session ciphertext is
  non-restorable residue and cleanup is best-effort. Master-password rotation
  is not vulnerable to restoration by its old envelope because its atomic
  commit replaces the master wrapper and clears the agent wrapper before
  reporting success.
- Settings → Change Password uses an explicit two-step master-password flow:
  verify the current password locally, then enter the replacement. It never
  routes a biometric session through the generic unlock screen, because a
  successful passkey assertion cannot recover the plaintext master password.
  The serialized rotation verifies the current password again before writing.
- Settings → Biometric Unlock uses the same in-Settings step-up pattern when
  enabling the factor. The shared `BiometricUnlockSetup` screen collects the
  explicit master password, calls `verifyPasskeySetupPassword`, then binds the
  WebAuthn ceremony to `setupPasskeyUnlockWithPassword`. A biometric session
  therefore stays in Settings instead of being routed through the generic
  unlock screen. Cancelling returns to the biometric status screen.
- Settings → Agent Password also collects the explicit current master password
  even when the active master session came from a passkey. The serialized
  setter unwraps and validates complete general-vault and V2 mnemonic recovery
  before writing `encryptedVaultKeyAgent`; passkey authority alone never stands
  in for plaintext master-password proof.
- `authTransition.ts` serializes session restoration plus
  lock/unlock/setup/removal/agent-factor/password/reset mutations across open
  views. Each WebAuthn ceremony carries a random
  per-service-worker epoch; any newer lock, password change, reset, factor
  removal, successful unlock, or worker restart makes the older result stale.
- Passkey payloads and stored wrappers are decoded and length-checked before
  cryptographic use (32-byte PRF input/output, 12-byte GCM IV, 48-byte wrapped
  general/mnemonic key, and WebAuthn credential IDs capped at 1023 bytes).
- Updating `lastUsedAt` is best-effort after successful hydration. Storage
  metadata failure cannot leave the UI reporting failure while caches remain
  silently unlocked, and every router branch returns a structured error.
- Explicit `lockWallet` broadcasts `suppressPasskeyAutoPrompt: true` after
  clearing auth state. Each UI surface that was already open keeps that flag
  only in renderer memory, so its unlock page skips the automatic prompt while
  retaining the manual biometric button. Closing and reopening the popup
  creates a fresh surface and auto-prompts again.
- `auth/sessionTermination.ts` acquires the wallet-secret operation lock before
  invalidating the auth epoch or clearing cached keys. This linearizes manual
  lock with account/seed mutations: a mutation that acquired the lock first
  finishes with its original key material, while a queued mutation observes a
  stale epoch and fails. Cached vault keys are never cleared halfway through a
  secret-state commit.
- `addKeyToVault` uses password encryption only for genuinely pre-migration
  wallets. If `encryptedVaultKeyMaster` exists but its cached data key has
  expired, account creation fails and asks for re-unlock; it cannot create a
  fresh mixed-format legacy entry at the auto-lock boundary.
- Automatic and manual biometric unlock share a renderer-local single-flight
  prompt gate. Starting either ceremony consumes that Unlock screen's automatic
  prompt. This prevents a successful manual unlock from scheduling a second
  WebAuthn prompt while the old Unlock screen remains mounted for its fade to
  Home; failed or cancelled ceremonies can still be retried explicitly.
- The unlock mascot is presentation-only and observes existing UI lifecycle
  state. Empty password remains sleeping even when focused; typing or an active
  password/passkey check becomes attentive; incorrect credentials become
  invalid; passkey cancellation falls back to sleeping/password mode; and a
  successful unlock commits one visual frame before the existing root fade.
  The mascot never starts, retries, cancels, or timer-gates authentication. The
  success frame is signaled at App's shared unlock-routing boundary because the
  secret-free cross-surface unlock broadcast can beat the originating callback.
  That committed success state also closes the outgoing Unlock screen's
  automatic passkey-prompt window before App clears renderer-local suppression
  for the next session, preventing a biometric prompt from appearing over Home
  after password unlock. Visible surfaces hold the completed success pose for
  500ms before the existing root fade so the sparkle reaction is legible;
  reduced-motion surfaces use a short 120ms static acknowledgment, and hidden
  sibling extension pages route immediately.
