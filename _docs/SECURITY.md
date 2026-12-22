# Extension security review

Before every commit touching extension code, review **General checks** and
every applicable section of the checklist below. Trace the change across
callers, trust boundaries, persisted records and effects, including unchanged
consumers. Check the relevant rules in [security invariants](./security/invariants.md)
and the [audit map](./security/audit.md), then follow the matching domains.
Fix failures before committing. Report any unverified device or release checks.

## Security domains

| Scope | Review |
| --- | --- |
| Trust, dependencies and exceptions | [Threat model](./security/threat-model.md), [worker architecture](./SECURITY_ARCHITECTURE.md) and [accepted risks](./security/risks.md). |
| Auth, credentials, agents, vaults | [Encryption and agent access matrix](./security/vault.md), [cached authorization](./implementation/sessions.md#native-session-restoration-and-wallet-surface-lease) and [credential lifecycle](./security/audit.md#credential-lifecycle-storage-caching-expiry). |
| Message handlers | [Route and sender policy, secrets, accounts, batches, WalletConnect, delegation and fees](./security/handlers.md). |
| Injected requests | [Content script message filtering and manifest permissions](./security/provider.md). |
| Network and identities | [Remote images, RPC, metadata, external URL inventory, diagnostics and privacy](./security/network.md). |
| Signatures | [EIP-712 and SIWE validation](./security/signatures.md), [clear signing registry](./security/network.md#clear-signing-registry-integrity) and [Trezor dependency review](./TREZOR_DEPENDENCY_REVIEW.md). |
| Persistence | [Storage keys and deferred backup](./security/storage.md), [schema](./STORAGE.md) and [migration/release checks](./PUBLISHING.md). |
| Reviews and transactions | [Recipient binding, orders, history, hardware and multi-token execution](./security/reviews.md) and [transaction security](./security/audit.md#transaction-security). |
| Safe and Bunker | [Safe owner boundaries](./security/audit.md#safe-multisig-boundaries), [Bunker lifecycle and release](./security/bunker.md) and [ERC-4337](./SAFE_BUNKER_4337.md). |
| Shield | [Privacy Pools release gates](./PRIVACY_POOLS_HANDOFF.md) alongside the [invariants](./security/invariants.md). |

Search for the effect or method directly, e.g. `rg -n -i 'revoke|restore' _docs/security`.
Update the affected domain when a boundary changes. Reserve this page for the
review procedure, routing and checks.

## Pre-Commit Security Checklist

When reviewing or making changes to extension code, verify the following:

### General checks:

- [ ] New service-worker logic lives in its owning `src/chrome/<domain>/`
      folder, not as another flat root-prefixed file. Any root exception is an
      entrypoint, policy-free compatibility facade, or documented shared primitive.
- [ ] The domain `README.md`, relevant `_docs/implementation/` guide, and mirrored
      `tests/<domain>/README.md` still describe the actual ownership and effect flow.
- [ ] New or modified implementation files remain below the ~400-line audit
      ceiling; transitional composition-root size budgets did not increase.
- [ ] Compatibility facades preserve exact exports and contain no storage,
      authorization, cryptography, network effects, or business policy.
- [ ] Architecture tests cover forbidden dependency direction, facade identity,
      and size budgets for newly extracted modules.
- [ ] No `console.log` of sensitive data (passwords, keys, secrets)
- [ ] No `eval()`, `new Function()`, or dynamic code execution
- [ ] No hardcoded secrets, API keys, or credentials
- [ ] Build passes: `pnpm build:extension`

### If you added/modified a background message route:

- [ ] Does the handler touch secrets (API keys, passwords, private keys, vault keys)?
- [ ] If it modifies secrets or accounts, does it check `getPasswordType() === "agent"` and block?
- [ ] Does the handler return secrets in the response? If so, is `isTrustedWalletUiSender(sender)` checked to prevent content scripts and web-accessible extension pages from requesting secrets?
- [ ] Could a compromised content script abuse this handler? Consider what happens if arbitrary messages are sent from a web page context.

### If you modified crypto, encryption, or storage:

- [ ] Are new salt and IV generated for each encryption operation?
- [ ] Is PBKDF2 iteration count still 600,000?
- [ ] Did you update BOTH read AND write paths for any changed storage keys? (Common bug: updating reads but forgetting writes in other handlers)
- [ ] Grep for the storage key name across all files to find every touchpoint.
- [ ] Do persisted crypto codecs reject unknown versions, malformed field
      shapes, oversized records, and ambiguous IDs before any write/migration?

### If you modified content scripts or inpage scripts:

- [ ] Does `inject.ts` still only forward the whitelisted message types?
- [ ] Are any new messages being sent from background to content scripts? Do they contain sensitive data?
- [ ] Is `e.source === window` still checked before forwarding messages?

### If you modified session/cache logic:

- [ ] Is auto-lock still enforced (cache expiry checked in getters)?
- [ ] Does opening/reopening popup or sidepanel after timeout keep the wallet locked instead of reviving expired caches?
- [ ] Does the `suspend` event still clear all caches?
- [ ] Does manual lock (`lockWallet`) still clear all caches and restorable session storage?
- [ ] Does manual lock acquire the wallet-secret operation lock before clearing cached vault/mnemonic keys?
- [ ] Does manual lock attempt the local recovery key first and the session half independently, accepting either confirmed deletion but showing a blocking retry state if neither succeeds?
- [ ] On simultaneous recovery-half failure, do all open wallet surfaces purge renderer auth state, suppress passkey auto-prompting, and receive the retry state while the worker blocks routine restoration?
- [ ] Does unified password/passkey restore require an authenticated exact
      timeout, current factor binding, and either same-surface continuity or a
      non-expired inactivity deadline?
- [ ] Can a newly opened renderer ID ever revive a record whose last
      authenticated heartbeat/idle deadline has expired? It must not.
- [ ] Does a coherent live passkey session make restoration a no-op that
      preserves its auth epoch and V2 mnemonic key?
- [ ] Does factor removal revoke the local restorable-session recovery half before
      its factor commit, preserving the factor if revocation fails?
- [ ] Do capability-only/view-only sessions require both an expiry-checked
      vault key and password type rather than accepting either partial alone?

### If you added a message handler that uses cached authorization capabilities:

- [ ] Does the handler call the central restoration primitive only when the
      coherent wallet capability generation is absent, leaving unified
      factor/lease/timeout policy inside that primitive?
- [ ] Does it avoid treating a null cached password as a lock signal? Fresh
      passkey sessions intentionally have no plaintext password.
- [ ] Does it re-read the operation-specific capability after a necessary cold
      restore and capture any auth epoch only after restoration completes?
- [ ] Are fresh-passkey, cold-worker finite, exact-expiry, and Never paths
      covered by tests?
- [ ] Is the handler added to the [Handlers with Session Restoration table](./implementation/sessions.md#native-session-restoration-and-wallet-surface-lease)?
- [ ] Without restoration, a cold handler fails after worker restart; with a
      redundant live restore, it can discard mnemonic authority or invalidate
      an in-flight master authorization.

### If you added new storage keys:

- [ ] Is sensitive data encrypted before storage?
- [ ] Is the key documented in the [Storage Keys Reference](./security/storage.md#storage-keys-reference)?
- [ ] Is `chrome.storage.sync` only used for non-sensitive data?
- [ ] Is the key included in the exact wallet-reset manifest when it belongs to
      the wallet identity?
- [ ] For an IndexedDB database/store change, is its version/schema documented,
      is the upgrade additive or migrated safely, and does wallet reset delete
      it explicitly outside the `chrome.storage` manifest?

### If you modified Ledger support:

- [ ] Does WebHID permission still originate from an explicit trusted-UI user gesture?
- [ ] Does the offscreen document receive no password, vault key, private key, seed phrase, or API key?
- [ ] Does the offscreen listener authorize the exact extension service-worker sender before dispatch?
- [ ] Is the connected device re-bound through the canonical public identity before every scan/sign?
- [ ] Is the recovered transaction/message/EIP-712 signer checked against the pinned account?
- [ ] Do account mutations remain master-only while agent sessions can sign but cannot reveal/add/remove?
- [ ] Does first-account onboarding defer Ledger persistence until after master credential initialization and retain the rollback marker through the write?
- [ ] Do Firefox builds omit the `offscreen` permission and offscreen JavaScript target?
- [ ] Were normal Bankr, private-key, seed-phrase, Ledger, Trezor, GridPlus, and
      view-only paths regression-tested at the appropriate automated/device
      boundary?

Trezor is explicitly classified as a direct signing EOA by
`accounts/accountTypePolicy.ts`, so external V3/V4 verifier protection includes
its stored addresses. Ledger, Trezor and GridPlus share a transaction-only
signer for single force inclusion. Preserve device and path binding at signature
release and recheck the GridPlus wallet UID and pairing generation.

### If you modified the Trezor transport:

- [ ] Is Connect exact-pinned, with runtime imports confined to `connectSdk.ts`?
- [ ] Are SDK environment, Suite targets, endpoints and upstream privacy changes reviewed?
- [ ] Does the dependency patch still enforce current tab, top frame, exact Suite origin/path, bounded replies and outbound URL checks?
- [ ] Are UUID correlation, operation serialization, matching cancellation, deadlines, abort checks and stale-result suppression covered?
- [ ] Does discovery rebind canonical identity and reject device/wallet drift?
- [ ] Does signing avoid address-export preflight while requiring exact pinned-account recovery before every effect, including after worker restart?
- [ ] Are SDK state/path/session identifiers excluded from storage and renderer messages?
- [ ] Are transaction, personal and EIP-712 signatures recovered against the exact reviewed account/payload before final authorization?
- [ ] Do Chromium bundles pass CSP/dynamic-code guards, and does Firefox omit Suite transport, setup and assets?
- [ ] Are emulator and representative physical-device results recorded before release?
