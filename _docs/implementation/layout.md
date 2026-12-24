# Side panel, popup and requests

## Sidepanel Support

The extension supports the Chromium Side Panel API when the runtime exposes
both `chrome.sidePanel.setPanelBehavior()` and `chrome.sidePanel.open()`.
Capability detection is deliberately vendor-neutral: Chrome and Brave use the
same sidepanel path. Arc remains an explicit popup-only exception through the
renderer-detected `isArcBrowser` policy. Multiple verified fallback layers keep
the popup available when an advertised sidepanel fails to open.

### Browser Compatibility

| Browser       | Sidepanel Support                    | Default Mode |
| ------------- | ------------------------------------ | ------------ |
| Google Chrome | ✅ Complete API                      | Sidepanel    |
| Brave         | ✅ Complete API                      | Sidepanel    |
| Arc           | ❌ Explicitly suppressed             | Popup        |
| Other Chromium forks | Capability-driven             | Sidepanel when the complete API exists |
| Firefox       | ❌ No `chrome.sidePanel` API         | Popup        |

### Capability and Arc Detection

Arc's sidePanel API is a "perfect phantom" — `sidePanel.open()` can resolve and
`getContexts()` can report a `SIDE_PANEL` context even though no usable panel is
rendered. Arc therefore needs its own explicit browser policy instead of being
grouped with every non-Google Chromium browser.

The service worker therefore treats the actual extension API as the general
capability boundary instead of requiring a `Google Chrome` UA brand:

```typescript
function detectSidePanelSupport(chromeApi): boolean {
  return Boolean(
    chromeApi?.sidePanel &&
      typeof chromeApi.sidePanel.setPanelBehavior === "function" &&
      typeof chromeApi.sidePanel.open === "function",
  );
}
```

The renderer separately detects Arc through `--arc-palette-title` in `App.tsx`
and onboarding, then persists `isArcBrowser`. Every async capability query,
mode transition, and service-worker initialization applies that Arc override
after the vendor-neutral API check. Runtime windowing does not inspect UA brand
strings.

### How It Works — Never Use `openPanelOnActionClick`

**Key design rule**: Never set `openPanelOnActionClick: true`. It's an all-or-nothing setting — when true, Chrome suppresses the popup completely. If the sidepanel doesn't work (Arc), there's no fallback and nothing happens on icon click.

Instead, the extension controls popup vs sidepanel via `chrome.action.setPopup()`:

- **Popup mode**: `setPopup({ popup: 'popup-init.html' })` → native popup opens on icon click
- **Sidepanel mode**: `setPopup({ popup: '' })` → `chrome.action.onClicked` fires → calls `sidePanel.open()` with try/catch fallback

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    Sidepanel Initialization Flow                            │
│                                                                             │
│  Background Service Worker Startup (initSidePanel):                         │
│    1. Always set openPanelOnActionClick: false                              │
│    2. Read isArcBrowser and sidePanelMode                                   │
│    3. If stored Arc → set popup and return (preference remains intact)      │
│    4. Re-check required sidePanel methods (vendor-neutral)                  │
│    5. If sidePanelMode === true and supported: setPopup('')                 │
│    6. Otherwise → setPopup('popup-init.html') (safe default)                │
│                                                                             │
│  Icon Click (action.onClicked listener, fires when popup=''):               │
│    1. Call sidePanel.open({ windowId })                                     │
│    2. Wait 600ms, verify via getContexts({ contextTypes: ['SIDE_PANEL'] }) │
│    3. If context exists → sidepanel is open, done                           │
│    4. If no context or open() threw → openPopupWindow() fallback            │
│                                                                             │
│  Transaction Request (openExtensionPopup):                                  │
│    1. If sidepanel mode → try sidePanel.open() with same verification      │
│    2. If verification fails → fall through to popup without rewriting mode │
│    3. If popup mode → open/focus popup window directly                      │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Configuration

| Setting     | Storage Key         | Default                                 | Description                                       |
| ----------- | ------------------- | --------------------------------------- | ------------------------------------------------- |
| Mode        | `sidePanelMode`     | `true` (after onboarding, if supported) | Whether to use sidepanel or popup                 |
| Legacy      | `sidePanelVerified` | Unused; released key remains resettable | Preserved only for storage compatibility          |
| Arc Browser | `isArcBrowser`      | Detected via CSS variable (legacy)      | Whether running in Arc browser (legacy detection) |

### UI Toggle

A sidepanel toggle button is available on both the **unlock screen**
(top-right corner) and **main view header** when the complete sidepanel API is
available and the browser is not Arc.

Fullscreen Quick Actions reads the effective saved mode when the menu opens.
It opens the window’s side panel from the selection gesture or asks the worker
to open or focus the detached popup. The wallet tab closes only after a
successful handoff. When the panel needs the window’s last tab, WalletChan
creates a replacement tab first. Returning leaves the preference unchanged.

When toggling from popup to sidepanel mode:

- The setting is persisted in `chrome.storage.sync`
- `chrome.action.setPopup({ popup: '' })` is called so `action.onClicked` fires on icon click
- A toast notification instructs user to close popup and click extension icon

When toggling from sidepanel to popup mode:

- `chrome.action.setPopup({ popup: 'popup-init.html' })` restores the native popup
- The service worker opens WalletChan's detached popup window before closing the sidepanel; native action popups cannot be used here because Chrome dismisses them during the sidepanel focus change
- The sidepanel uses `sidePanel.close()` on Chrome 141+, with `window.close()` as the compatibility fallback after the detached popup is confirmed open

### Transaction Requests

When a dapp requests a transaction, the extension opens the appropriate UI:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                     Transaction Request Flow                                │
│                                                                             │
│  1. Background receives eth_sendTransaction from dapp                       │
│  2. Stores pending tx in chrome.storage.local                               │
│  3. Broadcasts "newPendingTxRequest" message to all extension views         │
│  4. If sidepanel mode:                                                      │
│     a. Ping existing views — if "pong" response, view is open, done        │
│     b. Try sidePanel.open() + verify via getContexts                       │
│     c. If verification fails → fall through without rewriting preference   │
│  5. If popup mode (or fallback):                                            │
│     - Check for existing popup window → focus it                            │
│     - Otherwise create new popup window positioned at dapp window           │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Message Types for Sidepanel

| Type                   | Direction          | Description                                     |
| ---------------------- | ------------------ | ----------------------------------------------- |
| `ping`                 | Background → Views | Check if any extension view is open             |
| `pong`                 | Views → Background | Response indicating view is open                |
| `newPendingTxRequest`  | Background → Views | Notify views of new pending transaction         |
| `openPopupWindow`      | Views → Background | Request to open a popup window                  |
| `setArcBrowser`        | Views → Background | Notify background that Arc browser was detected |
| `isSidePanelSupported` | Views → Background | Check complete API support and stored Arc override |
| `setSidePanelMode`     | Views → Background | Enable/disable sidepanel mode                   |
| `switchSidePanelToPopup` | Views → Background | Close sidepanel, then open the replacement popup |

### Key Design Decisions

**Capability-driven sidepanel**: Sidepanel is enabled on Chrome, Brave, and
other Chromium browsers that expose the complete API WalletChan needs. Browser
vendor names are not used as a proxy for support.

**Verified fallback**: The `action.onClicked` listener and `openExtensionPopup()` both verify the panel after `sidePanel.open()`. If verification fails, they open a detached popup for the current request without mutating the user's stored preference.

**Never `openPanelOnActionClick`**: This setting is always `false`. Using `chrome.action.setPopup()` to control behavior provides a fallback path — `action.onClicked` fires when popup is empty, allowing try/catch around `sidePanel.open()`.

**Arc-specific exclusion**: Arc's renderer signal and stored `isArcBrowser`
flag remain a separate popup-only policy. This keeps Arc suppressed without
blocking capable Chromium forks such as Brave.

### CSS Handling

The extension detects if it's running in a sidepanel context by checking window dimensions:

- Sidepanel: height > 620px (browser provides more vertical space)
- Popup: height ≤ 600px (fixed popup dimensions)

When in sidepanel:

- `body.sidepanel-mode` class is added
- CSS adjusts to use full viewport height (100vh)

## UI Layout

### Popup Dimensions

- Detached window: 360px width, 680px height (created by `windowing/popupWindow.ts`)
- HTML: 360px width, 600px height (fixed for popup)
- Sidepanel: 100vh height (no max-height restriction)
- Font: Inter (UI), JetBrains Mono (code/addresses)

### Transaction/Signature Confirmation Layout

The confirmation views share the mobile confirmation shell:

```
┌─────────────────────────────────────────────────────────────┐
│  ←  │               Request title              │  Copy    │  ← Header
├─────────────────────────────────────────────────────────────┤
│                 < 1/2 >          Reject all                │  ← Queue
│                    Requesting app                           │
│                Human-readable meaning                       │
│               Review details / Advanced                     │
├─────────────────────────────────────────────────────────────┤
│  Signing with …                                             │
│  Reject                                  Confirm / Sign      │  ← Sticky
└─────────────────────────────────────────────────────────────┘
```

- **Back arrow**: Returns to the pending list or main view
- **Navigation**: Shared queue row before request identity; only shown when
  multiple combined requests exist
- **Reject all**: Uses the global combined-queue action
- **Title**: "Transaction request", "Batch request", or "Signature request"
- **Footer**: Shared sticky action layout keeps the pinned signer and decisions
  visible

### Pending Requests List

The list shows both transaction and signature requests. Each request shows:

- Request number badge (#1, #2, etc.)
- Origin favicon with white background (handles transparent icons)
- Origin hostname
- Type badge: **TX** (blue) or **SIG** (orange/warning)
- Chain badge with icon
- Relative timestamp ("2 mins ago")
- For transactions: Target address (truncated)
- For signatures: Method name (e.g., "Personal Sign", "Typed Data")

### Origin Favicon Styling

Origin favicons retain the existing icon container and letter fallback. Missing icons use the browser cache when supported; no third-party favicon lookup is made.

### Homepage Layout

The main view (after unlock) shows:

1. **Header**: Chat History button (Bankr accounts only), Lock button, Sidepanel toggle (if supported), Settings icon
2. **Account Switcher**: Account avatar/name and a compact address utility row:
   - Truncated active-account address
   - QR button (opens the existing Receive modal)
   - Copy button with inline icon feedback
   - Explorer link icon
3. **Primary Actions**: Send, Swap, Shield, and More. Shield currently opens a placeholder screen with the standard back-navigation header.
4. **Chain Selector**: Dropdown to select network where the current surface exposes it
5. **Pending Transaction Banner** (if any pending)
6. **Recent Transactions** (TxStatusList):
   - Shows last 5 transactions by default (filtered by current account)
   - Expandable to show all
   - Empty state: "No recent transactions"
7. **Footer**: "Chat with Bankr" button (Bankr accounts only)

**Note**: The home chat button opens a fresh unsaved conversation. The chat
header has History and New Chat actions; History opens saved conversations,
whose header retains its New Chat action. Returning after unlock restores the
existing conversation. Chat entry points are only visible for Bankr API
accounts. Private Key accounts do not have access to the Bankr chat feature.

### Lock Wallet Button

The header includes a lock icon button that allows users to manually lock the wallet:

- Clears the cached API key and password from memory
- Redirects to the unlock screen
- Useful for security when stepping away from the computer

Sends `lockWallet` message to background and redirects to the unlock screen.

### Reset Extension

The unlock screen first sends `privacyGetResetRisk`. When Shield data exists it
requires the user to acknowledge that the Shield phrase is saved or that the
fund-loss risk is accepted, then sends `resetExtension` with that exact boolean.
The handler is agent-password blocked, calls `clearAllAuthState()` before storage
mutation, aborts in-flight tx work through `performSecurityReset()`, then removes
wallet-owned storage through `chrome/walletResetStorage.ts`.

Before cache deletion, reset and fresh onboarding call
`invalidateAvatarImageCacheForWalletReset()` through the stable root facade.
`avatar/scheduler.ts` increments a wallet epoch, aborts active remote image
controllers, clears request deduplication state, and requires every
queued/decode/write stage to match the current epoch. Repository commits are
serialized; if an asynchronous storage write crosses reset,
`avatar/repository.ts` removes that stale entry before returning. A late
old-wallet response therefore cannot repopulate `ensAvatarImageCache` after a
replacement wallet starts.

`walletResetStorage.ts` is the stable facade over
`storage/resetManifest.ts`, the pure source of truth for reset-owned keys and
prefixes. It clears secrets/accounts (`encrypted*`, `pkVault`, `mnemonicVault`,
`privacyVault`,
`accounts`, `seedGroups`), pending request queues (`pendingTxRequests`,
`pendingSignatureRequests`, `pendingBatchTxRequests`,
`pendingWatchAssetRequests`, `pendingAddChainRequests`), WalletConnect routing
state (`walletConnectPendingRequests`, `walletConnectChainId`), cross-dapp batch
state (`crossDappBatch`, `bundleStatuses`), bridge state (`pendingBridges`),
short-lived sponsored-transfer recovery state (`sponsoredTransferIntents`),
wallet portfolio state (`portfolioSnapshots`, `portfolioSnapshotsV2`, `portfolioHoldingsCache`,
`hiddenPortfolioTokens`, `customTokens`, `customDelegates`,
`recentlyReceivedTokens`), and transient
result/artifact prefixes (`txResult:`, `sigResult:`, `rpcResult:`,
`addChainResult:`, `watchAssetResult:`, `batchTxResult:`, `batchTxAck:`,
`capabilitiesResult:`, `callsStatusResult:`, `notification-`, `fiProgress:`).
Keep that module in sync with `_docs/STORAGE.md` when adding new wallet-scoped
storage.

The reset handler separately closes and deletes IndexedDB
`walletchan-privacy-v1` while still holding the wallet-secret/reset barriers.
That database cannot be expressed in the `chrome.storage` reset manifest and
must remain explicitly wired through `background/composition/dataRoutes.ts`.

WalletConnect SDK identity is handled separately: reset first tears down the
current SDK and writes a replacement `walletConnectStorageNamespace`, then
clears the reset-owned keys above. The namespace is intentionally retained so
the replacement wallet cannot reopen the old SDK store.

### Footer Attribution

All main screens display a centered footer with attribution:

- **Text**: "Built by @apoorveth"
- **X Logo**: SVG icon linking to https://x.com/apoorveth
- **Pages with footer**:
  - Homepage (main view)
  - Unlock/Password screen
  - Onboarding (welcome, form steps, success)
  - Settings page
