# Assets and trust boundaries

## Threat Model

### What We Protect

| Secret          | Storage                                                                                          | In-Memory Cache                                    |
| --------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Master password | Never stored by current sessions. Released encrypted password-Never envelopes are accepted only as migration input; fallback-browser residue is removed across capability upgrades. | `cachedPassword` in `session/inMemoryCache.ts` via the `sessionCache.ts` facade |
| Agent password  | Never stored directly (encrypts vault key)                                                       | Not cached separately (same `cachedPassword` slot) |
| Password type   | `chrome.storage.session` (for session restoration)                                               | `cachedPasswordType` in `session/inMemoryCache.ts` |
| Passkey PRF output | Never stored. Produced by WebAuthn in a trusted extension page and sent over extension-internal runtime messaging for immediate service-worker wrap/unwrap; never forwarded to content scripts, webpages, or inpage code | Not cached after use |
| Bankr API key   | `encryptedApiKeyVault` (AES-256-GCM via vault key) or `encryptedApiKey` (legacy, password-based) | `cachedApiKey` in `session/inMemoryCache.ts`       |
| Private keys    | `pkVault` entries (AES-256-GCM via vault key or password, indicated by `salt` field)             | `cachedVault` in `session/inMemoryCache.ts`        |
| Seed phrases    | V2 `mnemonicVault` entries encrypted by a dedicated mnemonic key; V1 entries encrypted by the master password (plus read-only transitional shared-vault compatibility) | `cachedMnemonicKey` only in master/password or V2 passkey sessions; never in agent sessions. Reveal still requires explicit master-password verification |
| Vault key       | `encryptedVaultKeyMaster` / `encryptedVaultKeyAgent` (PBKDF2-wrapped); native password/passkey sessions also hold one encrypted, factor-bound general-key capability split across session/local storage | `cachedVaultKey` in `session/inMemoryCache.ts`     |
| Mnemonic key    | Master wrapper in V2 `mnemonicVault.masterWrappedKey`; independent V2 passkey wrapper in `passkeyUnlock.wrappedMnemonicKey` | `cachedMnemonicKey` as a non-extractable CryptoKey in password-master and fresh V2 passkey-assertion sessions only; it is deliberately absent after any cold passkey restoration |
| Privacy Pools phrase | `privacyVault.recovery`, encrypted by a dedicated privacy key with key-ID-bound AES-GCM AAD | Decrypted transiently for background derivation/rescan. It leaves the service worker only through the explicit main-password-gated trusted Settings reveal route, never through Private-mode initialization, ordinary Shield, or page/provider routes. |
| Privacy key | At least one master or purpose-separated passkey wrapper inside `privacyVault`; normal setup stores both. A native unified master session may include the exact verified key inside its split AES-GCM envelope; agent sessions never do. | `cachedPrivacyKey` as a non-extractable CryptoKey plus a zeroed-on-teardown 32-byte rewrap/session copy in master-password, matching passkey, and restored master sessions only; never in agent sessions |
| Privacy operation details | IndexedDB Shield, commitment, Unshield, ragequit, and private-portfolio records encrypted by the dedicated privacy key with complete-summary/key-ID/revision or record-header AES-GCM AAD | Note linkage, secrets, proof inputs, relayer payloads, calldata, and stored balance/price values remain background-only; the trusted renderer receives aggregates, bounded activity, and bounded decrypted chart points only |

### Trust Boundaries

```
UNTRUSTED                          TRUSTED (extension context)
-----------                        ---------------------------
Webpage JS (dapp)                  Background service worker
  |                                  - sessionCache.ts (session facade)
  |                                  - session/inMemoryCache.ts (credentials)
  v                                  - auth/walletUnlock.ts / authHandlers.ts
inpage.js (runs in page context)     - txHandlers.ts (signing)
  |                                  - crypto.ts / vaultCrypto.ts
  v
inject.ts (content script bridge)  Extension UI (popup/sidepanel)
  |                                  - Same origin as background
  v                                  - Communicates via chrome.runtime
background.ts (five-line entrypoint) → background/bootstrap.ts
  → background/messagePipeline.ts + background/composition/
  → hardware/offscreenManager.ts → authenticated hardware offscreen
       → Ledger WebHID signer
       → Trezor Connect exact-payload signer
  → privacy/protocol/ (pinned crypto/artifact boundary; no UI import)
  → privacy/deployment/ (compile-time-selected fixed-chain public-RPC identity check; no account input)
  → privacy/deposit/ (public quote + master-only non-submittable review preparation)
  → privacy/operations/ (encrypted durable operation; no signer/submission import)
  → privacy/prover/ (fixed-input offscreen worker; no secret release)
```

**Key principle**: The webpage and content script are untrusted. All validation
and routine secret handling happens in the background service worker. Private
keys and seed phrases reach only the exact trusted WalletChan UI document after
the corresponding explicit, master-password-gated reveal action; they are
never sent to content scripts, inpage code, webpages, or unrelated extension
documents.

Native `chrome.storage.session` is readable by the service worker and trusted
extension-origin pages, not only the worker; content scripts are excluded by
default. A trusted extension-page compromise can therefore read both halves of
a native restorable-session envelope and is inside the secret-bearing trust boundary. A
content-script compromise can read only the random local `sessionEncKey` half,
which is insufficient without the browser-session ciphertext.

---
