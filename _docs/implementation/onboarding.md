# Wallet initialization

## Onboarding Flow

When the extension is first installed or reset, users are guided through a step-by-step onboarding wizard in a full-page browser tab.

### Auto-Open on Install

The background service worker listens for the `onInstalled` event:

```typescript
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === "install") {
    const onboardingUrl = chrome.runtime.getURL("onboarding.html");
    await chrome.tabs.create({ url: onboardingUrl });
  }
});
```

### Onboarding Steps

The opening page reuses the animated unlock mascot with two actions:
**Create new wallet** and **Import or connect existing account**.
All onboarding screens use Midnight with no appearance switcher.

- New wallet: go directly to Password + Confirm password. The usual 8-character
  minimum, 256-character maximum and common-password policy apply. After the
  credential is initialized, `createOnboardingSeedAccount` generates a 12-word
  phrase entirely in the service worker and commits derivation index 0 through
  the existing seed-account persistence boundary. The phrase never enters the
  onboarding renderer. Its group is created with `backupPending: true`.
- Existing account: show Connect (Ledger where WebHID/offscreen is available,
  Safe, Bankr API) and Import (Private Key, Seed Phrase, View-only). Selecting a row
  opens its details directly. Seed Phrase starts in import mode and Private Key
  hides generation in this path. Details then lead to the same password form.
- Success retains the mascot with an **Open wallet** button.
  It preloads the existing sidepanel capability check and current window before
  the click, opens the sidepanel with user activation intact, and reuses the
  `openPopupWindow` route for unsupported browsers or a rejected panel open.
  Opening the wallet closes the onboarding tab through the existing App lifecycle.

`app/home/HomeBackupReminder.tsx` displays **Back up your wallet** below the account
switcher on Home when any stored seed group still has `backupPending: true`, regardless of
which account or public/private mode is selected. It opens that group's existing
`RevealSeedPhrase` screen via Account Settings. Reveal still requires explicit
master-password verification and rejects agent sessions. After password verification, the user checks the saved-words acknowledgment and selects **Finish
backup**. `confirmSeedBackup` removes only that group's non-secret flag under
live master authorization and the wallet-secret/storage locks. Viewing, copying,
navigating back, closing, locking, and worker/browser restarts never clear it.
Imports and older groups with no flag do not display a reminder. The flag is an
acknowledgment of user backup, not a new signing or recovery capability.

### Safe onboarding

**Safe** appears under Connect. `SafeOnboardingStep` automatically probes a pasted
Safe address through the existing `probeSafeAddress` route. Verified networks
show thresholds and expandable owner/security details, with per-chain portfolio
balances fetched through the existing bounded portfolio client (including omitted
token totals and DeFi positions). Missing provider rows do not prove zero holdings; loading and unavailable
balances remain distinct;
blocked configurations
are explicitly view-only and unavailable networks are reported with a retry.
Only public address/configuration metadata is collected before the password step.
After the marker-bound credential commit establishes the master session,
`onboardingSubmission` refreshes worker-owned verification receipts and requires
each reviewed chain's configuration epoch to match before calling the existing
master-gated `importSafeAccount` route. Missing/changed configurations fail with
a review-again instruction; account import failures use normal onboarding rollback.
No owner key is generated or imported. The Safe starts with its existing derived
observe/blocked capability until an eligible owner is added through Add account.

### Tab Auto-Close

When the user opens the extension popup after completing onboarding, the onboarding tab is automatically closed:

```typescript
// In App.tsx init()
const onboardingUrlPattern = chrome.runtime.getURL("onboarding.html") + "*";
const onboardingTabs = await chrome.tabs.query({ url: onboardingUrlPattern });
for (const tab of onboardingTabs) {
  if (tab.id) {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}
```

**Note**: This requires the `tabs` permission in manifest.json to query and close `chrome-extension://` URLs.

### Already Configured Check

`getOnboardingInitializationStatus` asks the service worker to verify a
structurally complete wallet: at least one account, a valid credential/master
wrapper shape, and every private/seed account backed by the required encrypted
key/group records. It does not infer completion from one ciphertext key. A
complete wallet goes directly to success without exposing account secrets.

### Ethereum RPC before account setup

The first welcome screen exposes **Configure Ethereum RPC**, before Create or
Import can trigger account lookups. `EthereumRpcSetupStep` and
`useOnboardingEthereumRpc` load the canonical Ethereum entry through the existing
trusted-UI `ensureNetworksInfo` route. Opening either screen makes no Ethereum
RPC request. Save normalizes and validates the URL, permits HTTP only for
local/private nodes, and probes only the entered endpoint with bounded
`eth_chainId`. A mismatch or unavailable endpoint stays on the form without
saving or trying a default provider. Successful chain ID 1 validation saves
through `updateNetwork`, preserving the built-in chain metadata, explorer,
visibility and other network preferences.

The selection uses the released `networksInfo` / saved-RPC repository rather
than an onboarding-only copy. It survives page reload, fresh initialization,
completion and ordinary wallet startup. Ethereum offers the same PublicNode read fallback switch as Edit Network.
Other URLs use only the entered endpoint. The initial active
network selection retains the existing account-flow policy; choosing an
Ethereum RPC changes Ethereum requests, not the defaults of other chains.

ENS identity, browsing and history timestamps, portfolio balance reads,
simulation, configured transaction clients, injected-provider and WalletConnect
RPC reads use the configured endpoint. `getEnsHistoryBlockTimestamp` now resolves
the saved Ethereum URL instead of a built-in constant. Safe receipt recovery
keeps a custom Ethereum endpoint exclusive, including during outages; it never
falls back to a built-in/canonical Ethereum provider when a custom URL is set.
Default Ethereum and other-chain receipt recovery retain their existing retry
behavior. Portfolio APIs, pricing, name-service gateways and other non-RPC
services remain separate and are not redirected to the Ethereum node.

`scripts/onboarding-rpc-runtime-qa.ts` runs a local chain-ID-1 Anvil node through
a recording proxy and disposable Chromium profiles, with external connections
blocked. It checks invalid/offline/wrong-chain URLs, first-screen request
silence, reload persistence, seed-preview resolution, private-key and seed
imports, new seed creation, ordinary native/ERC-20 balance reads, and zero
built-in Ethereum RPC attempts. Captures and screenshots default to
`/tmp/walletchan-onboarding-rpc-qa`.

### Transactional Fresh-Wallet Initialization

The policy-free `onboardingInitialization.ts` facade exposes the focused
`onboarding/state.ts`, `onboarding/lifecycle.ts`, and
`onboarding/credential.ts` boundaries. Together they prevent crashes, reloads,
or two onboarding tabs from leaving a half-configured wallet. Fresh creation
also retains a durable backup reminder:

1. `beginOnboardingInitialization` distinguishes authoritative wallet state
   (credentials, key wrappers, passkey records, PK/mnemonic/privacy vaults,
   accounts, and seed groups) from disposable pre-marker residue. Any unmarked
   authoritative state fails closed and requires explicit recovery/reset; it is
   never deleted as presumed setup debris. If no authoritative state exists,
   old dapp permissions, pending/result routes, wallet-scoped caches, session
   recovery, and synced account mirrors are cleared before the non-secret
   `{ version: 1, id, startedAt }` marker is written. Unrelated preferences are
   preserved, so ENS/avatar cache writes from the seed-address preview cannot
   strand a genuinely fresh setup.
2. The initial general vault-key wrapper and encrypted credential commit in one
   `chrome.storage.local.set()`. Subsequent account/seed mutations must still
   own the same initialization ID.
3. Settings-generated private keys and mnemonics are staged in renderer memory
   and shown for backup before persistence. Fresh-wallet creation is the explicit
   exception: `onboarding/seedAccount.ts` generates in the worker, rechecks the
   same marker owner and live master session inside the seed mutation lock,
   requires zero existing accounts, and creates the pending-backup group before
   persisting its encrypted mnemonic and derived key. Its response contains only
   the public account. `addSeedPhraseGroup` still has no generation fallback.
   The creation route delegates without an outer auth-transition queue: mnemonic
   authorization owns any cold-session restoration through that queue, then the
   domain rechecks master authority and marker ownership under the wallet-secret
   operation lock. Locked or expired sessions fail without blocking later auth
   operations; a cold master session without mnemonic authority requires fresh
   master-password unlock before creation.
4. Completion removes the marker only after the full wallet is structurally
   complete. If that housekeeping removal fails, later status checks recognize
   the complete wallet and remove only the marker—they never roll keys back.
5. Before the marker is written, WalletConnect sessions/pairings are torn down
   and its SDK storage namespace is rotated. Failure to persist that cutover
   aborts setup before any new credential exists, so an older wallet's peer
   sessions cannot attach to the replacement wallet.
6. The owning surface may roll back its incomplete transaction; another live
   onboarding surface is blocked. An abandoned marker becomes recoverable after
   15 minutes. Rollback, completion, manual lock, and secret/account mutations
   share the wallet-secret operation serializer so stale work cannot resurrect
   removed state.

The v0.x single-account migration lives in `accounts/legacyMigration.ts`. Both
the `onInstalled` path and the renderer safety-net serialize through the wallet
secret-operation lock and re-read storage inside it, so overlapping invocations
cannot commit different account IDs. `getActiveAccount()` also repairs a stale
or missing `activeAccountId` left by older builds by selecting the first intact account;
valid Bankr, private-key, seed, and view-only selections are never changed. A malformed
legacy sync address fails closed without creating an unusable account row or
deleting the encrypted credential.

### Build Configuration

The onboarding page has its own Vite build config:

| Target     | Config File               | Output                        |
| ---------- | ------------------------- | ----------------------------- |
| Onboarding | vite.config.onboarding.ts | build/static/js/onboarding.js |

Build command: `pnpm build:onboarding` (included in `pnpm build`)
