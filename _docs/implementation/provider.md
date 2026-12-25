# Injected provider and dapp permissions

## Provider Discovery (EIP-6963)

WalletChan implements [EIP-6963](https://eips.ethereum.org/EIPS/eip-6963) for multi-wallet discovery, allowing dapps to detect and display the wallet alongside other installed wallets.

### How It Works

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                                  Dapp                                        │
│                   1. Listens for eip6963:announceProvider                   │
│                   2. Dispatches eip6963:requestProvider                      │
└─────────────────────────────────────────────────────────────────────────────┘
                                    ▲
                                    │ CustomEvent with provider detail
                                    │
┌─────────────────────────────────────────────────────────────────────────────┐
│                         Inpage Script (inpage.js)                           │
│                                                                             │
│  On init:                                                                   │
│    1. Set window.ethereum (legacy support)                                  │
│    2. Dispatch eip6963:announceProvider event                               │
│                                                                             │
│  On eip6963:requestProvider event:                                          │
│    → Re-announce provider                                                   │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Provider Info

The wallet announces itself with the following EIP-6963 provider info:

| Property | Value                                      |
| -------- | ------------------------------------------ |
| uuid     | Random UUIDv4 (generated per page session) |
| name     | "Bankr Wallet"                             |
| icon     | Data URI of wallet icon (128x128 PNG)      |
| rdns     | "com.walletchan"                           |

### Implementation Details

Provider state and discovery live under `src/chrome/provider/inpage/`:
`announcement.ts` owns the frozen provider info, legacy claim, and EIP-6963
listener; `resultRouter.ts` announces after correlated initialization.
`impersonator.ts` is only the Vite entrypoint. The wallet announces on init and
re-announces on `eip6963:requestProvider` events.

### Backward Compatibility

The wallet maintains backward compatibility by:

1. Setting `window.ethereum` for legacy dapps
2. Announcing via EIP-6963 for modern dapps

Dapps that support EIP-6963 will show Bankr Wallet in their wallet selection UI. Legacy dapps will still work via `window.ethereum`.

### Multi-Wallet Conflict Handling

Some injected providers aggressively claim `window.ethereum` using
`Object.defineProperty` with a getter-only descriptor, which prevents another
provider from setting it via direct assignment. WalletChan handles this
gracefully:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                      window.ethereum Claim Strategy                          │
│                                                                             │
│  1. Try to delete existing window.ethereum property                         │
│     (clears getter-only descriptors if configurable)                        │
│                                                                             │
│  2. Try direct assignment: window.ethereum = provider                       │
│     (works if property doesn't exist or has a setter)                       │
│                                                                             │
│  3. If direct assignment fails, use Object.defineProperty with:             │
│     - configurable: true                                                    │
│     - writable: true                                                        │
│     - enumerable: true                                                      │
│                                                                             │
│  4. If all attempts fail:                                                   │
│     - Log a warning (not an error)                                          │
│     - Continue with EIP-6963 announcements                                  │
│     - Modern dapps will still discover the wallet                           │
└─────────────────────────────────────────────────────────────────────────────┘
```

**See**: `src/chrome/provider/inpage/announcement.ts` →
`setWindowEthereum()` for the full claim strategy implementation.

**Internal Provider References**:

To avoid issues with other wallets intercepting `window.ethereum`, all internal operations use the `providerInstance` variable directly:

- `setAddress` and `setChainId` message handlers use `providerInstance`
- `wallet_switchEthereumChain` captures `this` reference before async operations
- EIP-6963 announcements use `providerInstance`

This ensures the wallet functions correctly even when `window.ethereum` is claimed by another extension.

Some legacy multi-wallet routers discover providers through EIP-6963 and then
relay `window.ethereum` through their own JavaScript `Proxy`. Such routers may
invoke provider methods or access getters with the router proxy as the receiver
instead of the announced provider instance. WalletChan's public `request`,
legacy `send`, internal RPC callback, and getter-only `selectedAddress`
projection are receiver-independent. The origin-authorized address remains a
native private field; proxy compatibility does not expose the active-wallet
fallback or weaken the connected-origin account boundary.

### Injected dapp connection permissions

- `eth_accounts` is a non-interactive privacy check. It returns `[]` until the exact trusted page origin has been approved.
- The first `eth_requestAccounts` call crosses `impersonator.ts` → `inject.ts` → `background.ts`, synchronously opens the side panel from the original page gesture when sidepanel mode is enabled, persists a durable `pendingDappConnectionRequests` record, and opens the extension connection-confirmation screen. A window-bound request-family hint makes a cold renderer wait for that queue so persistence cannot race panel startup. The prompt has no age-based timeout. Non-interactive `eth_accounts` reads and already-connected account requests never trigger the early open.
- Background derives the canonical `http(s)` origin, tab, and frame from `chrome.runtime.MessageSender`; page-provided origin values are never authorization inputs. Cross-origin/subframe requests currently fail closed and must connect from the top-level site.
- Approval saves an ordered list of account IDs for the exact origin in `dappPermissions`. Both account methods return approved addresses with the site’s primary address first. Transactions and signatures use the requested approved signer and retain that binding through confirmation.
- A pending connection request sets the Chrome action badge to `1` only when
  there are no pending transaction, signature, batch, ERC-7715 permission, or
  cross-dapp batch approvals. Connection requests never increment or replace
  the existing approval count; approving, rejecting, or explicitly
  invalidating the request
  refreshes the badge.
- Settings → Connected dapps edits the saved list without a tab. The picker retains the order of checked accounts, appends new selections, and revokes the whole grant when saved with no accounts, just like Remove access or clearing the footer picker. Saving an empty selection in Connect site rejects the pending request.
- Switching to an approved address moves it to the front and emits the full list through `accountsChanged`. Selecting any other wallet account leaves the site unchanged until the user adds it. Revocation sends `accountsChanged([])` to matching open tabs.
- The page-world provider exposes a getter-only MetaMask-compatible
  `selectedAddress` for legacy dapps that do not re-read `eth_accounts`. It is
  derived from the same origin-scoped provider state: `null` before approval
  and after an empty account result or revocation, otherwise the currently
  authorized account. The synced/global wallet fallback is never projected.
- Account removal uses the same exact-origin revocation path before deleting a
  mapped account, so it disconnects affected sites instead of exposing the next
  global account as an implicit replacement.
- Injected `eth_sendTransaction` and signature intake re-check the exact
  browser-attested, top-level sender origin against `dappPermissions` before a
  pending request is created. Page-provided `origin` fields are display-only;
  unconnected, subframe, and navigation-race requests fail with EIP-1193 code
  `4100` through the normal storage result channel.
- Site title and favicon are bounded, display-only metadata. The canonical hostname is always the primary identity in confirmation and management UI.
- Connection prompts opened from an exact `*.eth.limo` / `*.eth.link` origin
  always show a non-blocking contenthash provenance pill. Configured
  local/custom IPFS gateways show it while WalletChan Browser is enabled and
  the gateway maps back to a cached `.eth` IPFS/IPNS resolution.
  Trusted wallet UI calls `getEnsContenthashLastUpdated`; the service worker
  queries the ENS subgraph for the current resolver's newest
  `ContenthashChanged` block and resolves that block timestamp through the
  bounded Ethereum RPC client. The pill mounts immediately with `Checking…`,
  then shows the elapsed time or a quiet `Unavailable` state; network failure
  never delays connection approval. The background build accepts the
  public `VITE_THE_GRAPH_API_KEY` / `NEXT_PUBLIC_THE_GRAPH_API_KEY` used by
  swiss-knife and compiles it only into the service-worker bundle; without a
  configured key it falls back to the legacy public ENS subgraph endpoint.
- Every connection prompt performs a wallet-UI-only
  `getDappConnectionReputation` lookup. The renderer supplies only the opaque
  pending request ID; `dapp/reputationClient.ts` resolves the durable
  Chrome-attested hostname and checks local phishing/custom-domain/directory
  snapshots. It never sends that hostname to a service or searches DeFiLlama.
  The separate `dapp/reputation/` domain owns bounded snapshot validation,
  SHA-256 content revisions, disposable IndexedDB persistence, bundled offline
  fallbacks, and a local detector. Threat and lookalike warnings retain priority;
  custom-domain inheritance remains explicit and dot-boundary checked. Directory
  recognition matches exact hosts with only `www.` normalization; shared-platform
  roots are excluded from positive recognition. Curated blocklist suffix matches
  retain source attribution. Negative coverage older than an hour warns unavailable;
  stale known threats still warn and require the existing acknowledgement.
- `background/lifecycle/reputationRefresh.ts` registers a five-minute alarm and
  starts non-blocking initialization on every worker startup. Downloads use fixed
  public snapshot URLs, no user identifiers, a 15-second deadline, and 8/4 MiB
  decompressed ceilings. Phishing revalidates every five minutes; directory data
  every 12 hours. ETags/check timestamps survive worker restarts; 304 never renews
  upstream `fetchedAt`. Failed or invalid/rollback updates preserve the last good
  snapshot. Connection checks never wait for an upstream request, initiate refresh,
  or fall back to the old hostname API. Startup failure cannot block wallet recovery.
- The additive `walletchan-reputation-v1` IndexedDB database contains public lists
  only and leaves accounts, permissions, vaults, and pending queues unchanged.
  Older installs need no migration: bundled `public/reputation/*.json` data covers
  empty/corrupt/unavailable caches immediately, while remote updates are independent.
  Refresh those checked-in assets with `tsx scripts/sync-reputation-snapshots.ts`.
  Connection icons accept packaged/browser-cache/raster-data sources only.
  `getDappConnectionFavicon` resolves an opaque pending request ID, verifies the
  live requesting tab origin, and reads Chrome’s processed `/_favicon/` cache
  for that exact page. Only a bounded PNG data URL reaches the renderer; no
  remote favicon URL is fetched. This lookup is independent of reputation and
  never delays Connect. Unsupported browsers and missing/closed tabs keep the
  icon hidden. Missing or failed icons leave no placeholder frame,
  and never trigger a remote favicon lookup. Explicit browser directory search
  and ENS contenthash provenance remain
  separate features with their existing network behavior. Legacy backend routes
  remain available for older extension releases.
- Request surfaces share the same origin presentation formatter. When
  WalletChan Browser is disabled, hosted and local gateway origins are not
  rewritten through the ENS resolution cache: connection, transaction,
  signature, batch, permission, watch-asset, pending-request, and activity
  identities show the literal requesting hostname. Hosted/local gateway marks
  use Chrome's processed favicon endpoint for that exact page URL, so display
  does not depend on a configured or running local IPFS gateway. Public
  `.eth.limo` / `.eth.link` origins retain their underlying ENS name only for
  contenthash provenance lookup even while their displayed identity is literal.
- Pending prompt storage is globally and per-origin bounded before mutation.
  Connection prompts allow one outstanding request per exact origin; add-chain
  and watch-asset prompts allow five per exact origin (with twenty globally).
  Existing transaction/signature/batch queues retain their stricter family
  limits. Capacity errors are returned durably to the waiting provider rather
  than silently dropping or replacing another origin's request.

### Dapp connection sync-quota recovery

The released per-tab account map could hit Chrome Sync's per-item size limit
before a dapp connection prompt was queued. `accounts/tabSelectionRepository.ts`
now owns device-local `tabAccounts`; the synced global active account and
address mirrors remain small. Worker startup/update and lazy locked reads copy
the old map before use, with an existing local map authoritative even when empty.
The legacy synced copy remains read-only for one release cycle. Existing tab
choices survive the migration, and a failed copy leaves legacy data unchanged.
The local reset manifest includes the new location; legacy sync cleanup remains
in its manifest. No permissions, wallet keys or pending request bindings change.
Provider account-read failures now return a bounded error instead of leaving an
unhandled background rejection.

`tests/accounts/tabSelectionStorage.test.ts` covers the 8 KiB boundary, concurrent
growth, copy failure, stale-source precedence and malformed rows. The production
`scripts/dapp-tab-quota-qa.mjs` reproduces the original error with
`--expect-quota-error` against an old build, then verifies migration, account
selection, injected account reads and explicit connection approval in an isolated
Chromium profile against the candidate. It never signs or submits.
