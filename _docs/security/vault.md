# Encryption and credential authority

## Encryption Specifications

| Parameter      | Value                                                   |
| -------------- | ------------------------------------------------------- |
| Algorithm      | AES-256-GCM (authenticated encryption)                  |
| Key derivation | PBKDF2-SHA256                                           |
| Iterations     | 600,000                                                 |
| Salt           | 16 bytes (random per encryption)                        |
| IV             | 12 bytes (random per encryption)                        |
| Vault key      | 256-bit random (generated once, encrypted per-password) |

New master and agent passwords are accepted only when they are 8 to 256
characters and do not match the common-password denylist in
`constants/securityPolicy.ts`. This creation policy is enforced in both the UI
and the background onboarding, agent-factor, and master-rotation boundaries.
Existing-password unlock and verification deliberately omit the minimum so a
legacy wallet with a shorter password cannot be stranded.

**Files**: the stable `crypto.ts` and `cryptoUtils.ts` facades cover the `cryptography/` audit domain (`types.ts` for the released envelope, `base64.ts` for bounded codecs, `passwordKey.ts` for fixed PBKDF2 policy, `passwordCipher.ts` for legacy AES-GCM records, `vaultKey.ts` for 32-byte vault-key wrapping/direct encryption, and `credentialStorage.ts` for vault-first legacy-compatible Bankr lookup). The policy-free `vaultCrypto.ts` facade covers the `vault/` audit domain (`entryCrypto.ts` for released password/vault-key transforms, `accountIntegrity.ts` for local key binding, `generalIntegrity.ts` for general-key recovery proof, `recordCodec.ts` for bounded released-V1 decoding and the unique-ID mutation gate, `repository.ts` for exact `pkVault` V1 storage, and `operations.ts` for serialized mutation/hydration/migration preparation). The stable `mnemonicStorage.ts` facade covers the `mnemonic/` audit domain (`record.ts`, `crypto.ts`, `repository.ts`, `operations.ts`, and `recovery.ts` for encrypted-vault compatibility; `derivation.ts` for pure BIP39/BIP44 operations; `masterAccess.ts` for the call-stack-only master capability; `integrity.ts` for master-recovery/account proof; and `addressPreview.ts`, `accountPersistence.ts`, and `accountHandlers.ts` for seed-account workflows). The `passkey/` audit domain contains `record.ts`, `keyWrapping.ts`, `repository.ts`, `status.ts`, `setup.ts`, `hydration.ts`, and `removal.ts`; `passkeyUnlockCrypto.ts` and `passkeyUnlock.ts` remain stable facades. Stable `secretRevealHandlers.ts` and `masterAuthorization.ts` facades cover `secrets/revealHandlers.ts` and `secrets/masterAuthorization.ts`, where plaintext release remains lock-held, epoch-bound, master-only, and revalidated after asynchronous reads.

The `privacy/` audit domain owns the exact `privacyVault` record, dedicated-key
encryption and wrappers, repository, lifecycle preparation, and idempotent
first-Private-mode identity initialization.

See [`SECURITY_ARCHITECTURE.md`](../SECURITY_ARCHITECTURE.md) for the enforced
dependency direction, background-message audience contract, critical operation
shape, compatibility-facade policy, and behavioral test requirements used to
decompose these modules for external audit.

---

## Vault Key System Architecture

WalletChan uses a **two-tier encryption** system (vault key wrapping) to enable multiple passwords to decrypt the same data without key duplication:

```
Master Password → PBKDF2 (600k) → Decrypt encryptedVaultKeyMaster → General Vault Key (256-bit)
Agent Password  → PBKDF2 (600k) → Decrypt encryptedVaultKeyAgent  → Same General Vault Key
Passkey PRF     → HKDF("vault") → Decrypt wrappedVaultKey          → Same General Vault Key
                                         ↓
                  General Vault Key → AES-256-GCM → Decrypt:
                                    - encryptedApiKeyVault
                                    - pkVault entries (salt === "")

Master Password → PBKDF2 (600k) → Decrypt V2 masterWrappedKey ┐
Passkey PRF     → HKDF("mnemonic") → Decrypt wrappedMnemonicKey├→ Dedicated Mnemonic Key
Agent Password / General Vault Key ────────────────────────────┘  (no access)
                                                                  ↓
                                      V2 mnemonicVault entries with per-group AAD

Master Password → PBKDF2 (600k) → AES-256-GCM → V1 mnemonicVault entries

Master Password → PBKDF2 ───────────────────────────────┐
Passkey PRF     → HKDF("privacy") ──────────────────────┼→ Dedicated Privacy Key
Agent / General / Mnemonic keys ────────────────────────┘  (no access)
                At least one wrapper is required; normal setup stores both.
                                                           ↓
                                      privacyVault recovery with key-ID AAD
```

Onboarding uses the fresh master session for optional passkey enrollment.
It passes the authorization epoch from `canSetupPasskeyUnlock` through to
`setupPasskeyUnlock` without resending the password. A stale session cannot
authorize setup after the device prompt.

Passkey setup requests PRF evaluation as part of the user-verifying WebAuthn
registration ceremony. When registration returns `prf.results.first`, that
output is used directly to wrap the vault key; otherwise setup performs a
user-verifying assertion to obtain the same credential-bound PRF output.

### Storage Format Detection

**Vault-key encrypted** (current, v1.3.0+):

- `salt === ""` in keystore object
- Encrypted directly with vault key (no PBKDF2 derivation)
- Both master and agent passwords can decrypt (via vault key)

**Password encrypted** (legacy, pre-v1.3.0):

- `salt !== ""` (16-byte base64 salt)
- Encrypted with PBKDF2-derived key from password
- Only the specific password that encrypted it can decrypt
- Supported for backward compatibility during migration

### Migration Strategy

**Automatic migration** on first unlock after v1.3.0 upgrade:

1. `auth/walletUnlock.ts` authenticates the master password and invokes
   `auth/legacyVaultKeyMigration.ts` → `migrateToVaultKeySystem()`
2. Generate 256-bit random vault key
3. Encrypt vault key with master password → save to `encryptedVaultKeyMaster`
4. Re-encrypt API key with vault key → save to `encryptedApiKeyVault`
5. Re-encrypt all private keys with vault key → update `pkVault` entries (`salt: ""`)
6. Leave V1 seed phrases master-password encrypted. Successful passkey setup later converts them atomically to a V2 dedicated-mnemonic-key vault.

**Partial migration detection**: If the general vault-key system exists (`encryptedVaultKeyMaster` present) but private keys remain password-encrypted (`salt !== ""`), migration is completed on the next master-password unlock. A partial `encryptedVaultKeyMaster` + legacy `encryptedApiKey` state is likewise recovered and atomically converted on master unlock; passkey/agent sessions refuse to report a half-unlocked Bankr wallet until that password-only ciphertext is migrated. Authentication hydration and credential updates share one operation lock through their final cache commit so an older key read cannot overwrite a concurrent newer credential in memory. V1 mnemonics deliberately remain supported until explicit passkey setup converts the complete vault in one commit.

### Password Type Persistence (v1.3.0+)

To maintain agent password access control guards across service worker restarts:

**Storage**: `chrome.storage.session.passwordType` (stored alongside session password)

**Restoration**: When `tryRestoreSession()` succeeds, `passwordType` is restored to `cachedPasswordType`, ensuring operations remain blocked for agent password sessions even after restart. Restoration shares the serialized auth-transition queue with manual lock and factor/password mutations, so an in-flight restore cannot resurrect credentials after a newer lock. Manual lock also sets a worker-local restoration barrier before teardown; if both durable-half deletions fail, every open UI receives `walletLockFailedExternal` and later routine restore attempts in that worker fail closed until fresh explicit authentication.

**Critical**: Without password type persistence, agent password users could temporarily bypass guards (reveal private keys, change settings) after service worker restart until manual lock/unlock. This is now mitigated in v1.3.0+.

---

### Add-account seed navigation

The Add account chooser shows only the existing public seed-group summaries
before its new-account cards. The saved group’s + Add action does not grant
mnemonic access: both it and the direct Seed phrase setup entry call the existing
`ensureMnemonicAccess` gate. Signing-only legacy biometrics lead to the
upgrade notice; cancelled/failed step-up cannot open the seed workflow.
Seed setup and derivation recheck access on submission, and background
`resolveMasterMnemonicAccess` plus epoch-bound secret-operation locks still
reject locked, agent, stale, or missing-mnemonic-capability sessions. Listing
groups does not reveal words or keys. No storage, message audience, or signing
authority is added by this navigation change.

## Agent Password Access Control

The agent password model restricts what operations are available when the wallet is unlocked with the agent (secondary) password vs. the master password.

### Access Matrix

| Operation                        | Master | Agent       | Guard Location                                                                 |
| -------------------------------- | ------ | ----------- | ------------------------------------------------------------------------------ |
| Unlock wallet                    | Yes    | Yes         | `auth/walletUnlock.ts` + `auth/sessionHydration.ts`                             |
| Sign/send transactions           | Yes    | Yes         | `txHandlers.ts`                                                                |
| Sign messages                    | Yes    | Yes         | `txHandlers.ts`                                                                |
| Add/remove/confirm cross-dapp batch | Yes | Yes         | `crossDappBatchHandlers.ts` (no extra gating — same as single tx submission)   |
| Canonical WalletChan EIP-7702 batch authorization | Yes | Yes | `delegation/authorityPolicy.ts` (stable `delegatedAuthorityPolicy.ts` facade) - routine default delegate remains agent-capable |
| Install a custom/non-default EIP-7702 delegate | Yes | **BLOCKED** | `delegation/authorityPolicy.ts` at initiation and again at the raw-send boundary |
| Approve an ERC-7715 delegated permission | Yes | **BLOCKED** | `erc7715/confirmation.ts` + grant-storage commit guard                          |
| Revoke EIP-7702 / ERC-7715 authority | Yes | Yes | Revocation handlers use the routine signing policy because they reduce authority |
| Reveal private key               | Yes    | **BLOCKED** | `background/secretManagementRouter.ts` transport + `secrets/revealHandlers.ts` |
| Change API key/address           | Yes    | **BLOCKED** | `auth/bankrCredentialUpdate.ts` + verified atomic account/credential commit; legacy cached-password-only mutation fails closed |
| Change master password           | Yes    | **BLOCKED** | `auth/masterPasswordRotation.ts` - `handleChangePassword()`                    |
| Add Bankr account (with API key) | Yes    | **BLOCKED** | `background/accountManagementRouter.ts` + `auth/bankrCredentialUpdate.ts`      |
| Add private key account          | Yes    | **BLOCKED** | `background/accountManagementRouter.ts` + the private-key vault boundary       |
| Add impersonator account         | Yes    | **BLOCKED** | `background/accountManagementRouter.ts`                                        |
| Create onboarding seed account   | Yes    | **BLOCKED** | `onboarding/seedAccount.ts` requires the live marker owner and zero accounts; seed persistence rechecks live master authorization and marks deferred backup |
| Confirm seed backup              | Yes    | **BLOCKED** | `mnemonic/backup.ts` clears only group reminder metadata under master/operation/storage locks; no secret response |
| Add seed phrase group            | Yes    | **BLOCKED** | `background/accountManagementRouter.ts` → `mnemonic/accountHandlers.ts`        |
| Derive seed account              | Yes    | **BLOCKED** | `background/accountManagementRouter.ts` → `mnemonic/accountHandlers.ts`        |
| Reveal seed phrase               | Yes    | **BLOCKED** | `background/secretManagementRouter.ts` transport + `secrets/revealHandlers.ts` |
| Remove account                   | Yes    | **BLOCKED** | `background/accountManagementRouter.ts` + account-removal privacy boundary     |
| Initialize Privacy Pools recovery | Yes | **BLOCKED** | `background/privacyRouter.ts` → `privacy/identity.ts`; already-ready status is non-secret and does not reopen the vault |
| Run Privacy Pools readiness check | Yes | Yes | Fixed public active-profile deployment fields plus packaged proof fixtures only; no account, phrase, balance, signing, or transaction input |
| Run Privacy Pools prover QA self-test | Yes | Yes | Trusted-UI-only route returns aggregate self-test timing only; no proof, signal, fixture, input, phrase, or wallet key |
| Quote an active-chain Shield amount | Yes | Yes | Read-only exact-account public balance/fee/gas simulation; impersonators rejected and no intent, note, signer, or submission exists |
| Prepare an active-chain Shield review | Yes | **BLOCKED** | Decrypts recovery only under the wallet-secret lock and a live master epoch; exact-shape validation pins the accepted public gross quote to the entered net amount and produces a non-persisted, non-submittable background intent with no calldata or commitment material returned |
| Persist an active-chain Shield operation | Yes | **BLOCKED** | `privacy/operations/prepare.ts` repeats deployment/quote/account/master checks, verifies the accepted public gross quote pin against the entered net amount, requires the authenticated dedicated privacy capability from a password or fresh matching biometric master session, atomically reserves a distinct index, and encrypts sensitive operation details before the trusted confirmation request exists; phrase reveal remains explicit-main-password-only |
| Confirm/submit active-chain Shield | Yes | **BLOCKED** | Trusted account-pinned pending request; encrypted intent, deployment, account, and master epoch are rechecked at confirmation and the final effect boundary. Sepolia supports private-key/seed-phrase/Ledger/Trezor but blocks Bankr; mainnet also supports Bankr. Ledger and Trezor keep the prompt pending through device approval and begin the privacy effect only at the final pre-broadcast boundary. Impersonators never submit. |
| Prepare/submit private Unshield | Yes | **BLOCKED** | Wallet-wide privacy authority: no active public account is accepted in the request or consulted during quote/proof work. `privacy/withdrawals/` validates the dedicated master capability, signed relayer economics, roots, membership, proof signals, auth epoch, and nullifier immediately before POST. |
| Preview public Shield recovery | Yes | **BLOCKED** | `privacyPreviewRagequit` requires live master authorization and returns every locally verified ragequittable deposit as only a bounded opaque commitment-record ID, timestamp, account metadata, source-operation binding, and current whole-commitment amount; a valid lookup with none returns an empty collection. Preview does not start the disposable global-event backfill; preparation still fail-closes by checking the selected current nullifier onchain before proof generation and again inside the final claim. Preview may materialize already-indexed encrypted commitment state but creates no proof, recovery intent, claim, pending request, or external effect. |
| Prepare/confirm public Shield recovery | Yes | **BLOCKED** | `privacy/ragequit/` requires the original depositor, repeats every selected opaque commitment ID plus optional transaction-detail source binding, and rejects duplicates, mixed accounts, stale status, or account/source/amount drift. A single exit uses the normal pinned request for all five signing account types; 2–8 same-account exits use one immutable EIP-7702/ERC-7821/Bankr atomic batch whose operation-ID/call order and encrypted claims are rechecked at the final effect boundary. Ledger and Trezor batches fail closed and exit one commitment per device-signed transaction. Impersonators never submit. |
| Reveal/restore/rescan Privacy Pools recovery | Yes | **BLOCKED** | `background/privacyRecoveryRouter.ts` requires the exact trusted UI plus explicit main-password proof or a live master epoch; plaintext reveal is confined to the Settings leaf and restore resets only rebuildable privacy state |
| Initiate token transfer          | Yes    | Yes         | `txHandlers.ts` - creates PendingTxRequest                                     |
| Reset extension                  | Yes    | **BLOCKED** | `background/resetRouter.ts` requires an explicit boolean Shield-loss acknowledgement when Shield data exists, then uses the exact `storage/resetManifest.ts` |
| Set/remove agent password        | Yes    | **BLOCKED** | `auth/agentFactorHandlers.ts`                                                   |
| Set/remove passkey unlock        | Yes    | **BLOCKED** | Stable `passkeyUnlock.ts` facade over focused status/setup/hydration/removal boundaries; setup/removal require master authorization |

### How Guards Work

Every blocked operation resolves the live password type from `sessionCache.ts`
and requires a master session before executing sensitive logic. Persistent
delegated-authority changes additionally capture the auth epoch and re-check
both that epoch and the live master type at their grant-storage/raw-send
linearization point. These guards are **backend-enforced** (defense-in-depth),
independent of UI-level hiding/disabling.

V2 biometric unlock hydrates `passwordType: "master"`, the cached general vault
key, and the separate cached mnemonic key,
but intentionally does not cache the plaintext master password. Operations
whose cryptography needs only those capabilities (private-key/seed-phrase account
creation, seed account derivation, and Bankr API credential creation/update)
accept them as a valid master session. V1 passkeys existed only in unreleased
local development builds. Their decoder retains routine signing compatibility
to avoid stranding developer profiles, while the UI intentionally requires V2
reconfiguration before every new local-account setup path. Seed/private-key
reveal, master-password rotation, agent-password wrapping, and passkey removal
still require explicit master-password verification. Agent-factor setup accepts
a fresh or cold-restored passkey master session only after the user separately
enters a master password that proves complete general and V2 mnemonic recovery.
Agent sessions
can unwrap only the general vault key for routine signing, so every seed operation
is guarded by the background-resolved password type before mnemonic decryption.
Routine transaction/message signing and canonical WalletChan EIP-7702 batch
authorization remain agent-capable. Issuing a reusable ERC-7715 capability or
installing a non-default EIP-7702 delegate is master-only; revoking either kind
of authority remains agent-capable.

**Pattern**:

```typescript
// At the TOP of the handler, before any logic
if (getPasswordType() === "agent") {
  return { success: false, error: "This operation requires master password" };
}
```

---
