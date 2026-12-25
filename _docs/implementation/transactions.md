# Transaction lifecycle

### Pending Transaction Replacement

Ordinary pending transactions signed by Private Key, Seed Phrase, and Ledger
accounts expose **Cancel** and **Speed Up** in Transaction details. Bankr,
impersonator, fee-token/UserOperation, force-inclusion, already-superseded,
access-list, type-3, and type-4 submissions do not enter this path.

`prepareTransactionReplacement` is a trusted-wallet-UI route that accepts only
the stored history ID and replacement kind. The service worker resolves the
exact history-bound account and configured RPC, requires a still-unmined RPC
transaction with the same hash/from/chain, and requires its nonce to equal the
account's `latest` count so an older queued nonce is handled first. Speed Up
copies the RPC transaction's to/value/calldata/gas; Cancel creates a zero-value,
empty-calldata self-transfer. Both reuse the exact pending nonce.

Replacement priority fee is rounded up by 12.5%, safely above geth's common
10% price-bump threshold. Max fee is rounded up by 30%, then both suggestions
are raised to the current Fast tier/base-fee headroom when that is higher. The
background stores the minimum replacement fee floor in the pinned request.
The normal transaction confirmation screen preselects those fees, keeps gas
editable above the floor, locks the replacement nonce and transaction content,
and revalidates the exact nonce plus fee floor in the
PK/seed/Ledger/Trezor confirmation
handlers before any key or device signing begins.

Back from pending transaction details, plus Back or Reject from either
replacement review, returns to Home with Activity selected. Replacement Reject
pre-navigates before durable prompt removal, and Home resolves its monotonic
Activity/Holdings triggers by whichever counter is newer.

## Transaction Flow

### 1. Dapp Discovers & Connects to Wallet

Modern dapps (EIP-6963):

```javascript
// Dapp listens for wallet announcements
window.addEventListener("eip6963:announceProvider", (event) => {
  const { info, provider } = event.detail;
  // info.name === "Bankr Wallet"
  // provider is the EIP-1193 provider
});

// Dapp requests wallets to announce
window.dispatchEvent(new Event("eip6963:requestProvider"));
```

Legacy dapps:

```javascript
// Direct access to injected provider
const provider = window.ethereum;
```

### 2. Dapp Initiates Transaction

```javascript
// Dapp calls (works with both EIP-6963 provider or window.ethereum)
await provider.request({
  method: "eth_sendTransaction",
  params: [
    {
      to: "0x...", // null for contract deployment
      data: "0x...",
      value: "0x0",
      // Optional gas params (forwarded through full pipeline if present):
      // gas, gasPrice, maxFeePerGas, maxPriorityFeePerGas
    },
  ],
});
```

**Contract Deployment**: When the `to` field is `null` (not address zero), the transaction is treated as a contract deployment. This is supported across both Bankr API and Private Key accounts. The confirmation UI shows a "Contract Deployment" badge instead of a recipient address.

**Gas Parameters**: Dapp-provided gas fields (`gas`, `gasPrice`, `maxFeePerGas`, `maxPriorityFeePerGas`) are forwarded through the full pipeline (impersonator → inject → background → pending storage). These are used as defaults in gas estimation and sent to the Bankr API or local signer.

### 3. Impersonator Validates & Forwards

`src/chrome/provider/inpage/transactionAdapter.ts`:

- Validates chain ID is in allowed list (1, 137, 8453, 130)
- Creates unique transaction ID
- Allows `to` to be null for contract deployment transactions
- Forwards dapp-provided gas parameters (`gas`, `gasPrice`, `maxFeePerGas`, `maxPriorityFeePerGas`) if present
- Posts message to content script
- Returns Promise that resolves when tx completes

### 4. Content Script Bridges to Background

`src/chrome/provider/contentBridge/signingRoutes.ts`:

- Receives `i_sendTransaction` message
- Generates a unique `txId` (UUID) in the content script
- Immediately starts watching `chrome.storage.onChanged` for a `txResult:{txId}` key (via `waitForStorageResult`)
- Sends a **fire-and-forget** `chrome.runtime.sendMessage` to background (no callback) with the `txId` included
- When the storage result appears, forwards it back to inpage via `postMessage`
- Installs no age-based timeout. The listener remains active until the user or
  an explicit authorization/session/account/reset lifecycle resolves the
  request and publishes its durable terminal result.
- **Security**: Only forwards whitelisted message types from background to the webpage (`setAddress`, `setChainId`, `setAccount`). All other background broadcasts are not forwarded, preventing dapps from eavesdropping on wallet events.

> **Why no sendMessage callback?** Chrome MV3 swallows `sendResponse` calls when multiple `onMessage` listeners exist across extension contexts (background + popup/sidepanel). The storage-based approach is immune to this because it bypasses the message channel entirely.

### 5. Background Stores Pending Transaction & Opens the Request Surface

`src/chrome/background.ts`:

- Uses the `txId` provided in the message (generated by content script)
- Validates and normalizes `tx.value` through `src/chrome/transactionValidation.ts`; malformed values write a `txResult:{txId}` error and are not stored as pending requests
- Stores pending transaction in `chrome.storage.local`
- Updates extension badge with pending count
- Opens the configured confirmation surface for user confirmation. On browsers
  with side-panel support, missing `sidePanelMode` defaults to enabled; an
  explicit `false` preserves popup mode. When enabled, the content bridge sends
  `openProviderRequestSidePanel` synchronously from the original user gesture
  for dapp connection prompts, single transactions, ERC-5792 batches, signatures, and
  `wallet_requestExecutionPermissions`. Before sending that presentation-only
  signal, `contentBridge/requestSurfacePreflight.ts` synchronously reuses the
  bounded provider envelope validation plus the content-script-attested active
  chain, connected-origin state, account address, and account type. Connection
  preflight requires an unconnected `eth_requestAccounts` call with a valid
  active account; `eth_accounts` remains non-interactive. Invalid
  payloads, disconnected origins, stale/wrong-chain requests, unsupported
  batch versions, ineligible ERC-7715 account types, and signer/`from`
  mismatches therefore return through the normal provider error. Signature
  preflight also runs the complete bounded EIP-712 schema/raw-delegation policy
  and requires a finite typed-data `domain.chainId` to match the request's
  active chain, mirroring every synchronous signature rejection before storage.
  Batch preflight mirrors wallet-type/chain support, caller binding, and unsafe
  self-recursion policy. ERC-7715 preflight mirrors request count, account type,
  supported delegate chain, address binding, permission data, and rule policy
  before its network-backed delegation eligibility checks.
  These failures return without opening a sidepanel or recording a loading
  hint. The background
  repeats all validation authoritatively before persistence. The early signal
  still runs before authorization or storage awaits can consume Chromium's
  transient user activation. This policy is identical in normal and fullscreen
  browser windows. If a fullscreen
  side-panel open still fails after the gesture is consumed, WalletChan leaves
  the dapp in place and shows a native notification whose click retries the
  panel open with a fresh user gesture.
- The synchronous open also records a ten-second, window-scoped, one-shot
  request-family hint. A cold popup/sidepanel consumes it through the trusted-UI
  `getProviderRequestSurfaceHint` route before loading the five approval queues.
  If the hinted queue is not persisted yet, `app/initialApprovalRequests.ts`
  keeps the request-shaped skeleton visible and polls only that queue for up to
  five seconds. `app/lazyScreens.ts` simultaneously preloads the hinted review
  chunk. As soon as the matching durably pinned request and current lock state
  are available, `app/initialApprovalRoute.ts` selects that exact review family
  and releases the skeleton; homepage, WalletConnect, secondary request,
  account-list, and active-dapp hydration continue concurrently behind the
  visible review. ERC-5792 intake persists its pinned request with
  `intakeStatus: "validating"` before any network-backed atomic-delegate probe,
  so the actual batch review paints immediately. Confirm, edit, split, move,
  and reject-all controls remain unavailable until transport/capability
  validation, the bundle-status commit, and final authorization revalidation
  succeed and atomically remove that marker. The request's own Reject action
  remains available during gas estimation and provisional intake; removal wins
  safely if it races validation. Bankr and both local wallet paths
  also reject a validating record in the service worker, so renderer state can
  never make the provisional prompt actionable. Successful request persistence clears any hint the
  renderer did not already consume. The renderer therefore never paints Home
  between panel open and the transaction, batch, signature, or ERC-7715 review
  screen. The hint contains no request payload, origin, account, or
  authorization data and can never produce an actionable confirmation by
  itself.

### 6. Confirmation Surface Auto-Opens

The extension automatically opens the configured confirmation surface when a
single transaction, batch transaction, signature, or ERC-7715 permission
request is received:

- Popup positioned at **top-right of the dapp's browser window**
- Works correctly across **multiple monitors** (follows the dapp's window)
- Sidepanel mode opens the panel in both normal and fullscreen Chrome windows;
  explicit popup mode and unsupported browsers retain the popup path
- If popup already exists, focuses the existing window instead of creating a new one
- Shows the **newest transaction** by default (e.g., "2/2" not "1/2")

### 7. User Confirms Transaction in Popup

`src/App.tsx` + `src/components/TransactionConfirmation.tsx`:

- If wallet locked (API key not cached): shows unlock screen first
- Shows pending transaction banner if requests exist
- Displays: origin (with favicon), network, to address (with labels), value, data
- **Gas estimation** fetched on mount via `estimateGas` message to background (see Gas Estimation below)
- **Address nonce** appears as an editable decimal field in Advanced details for
  native-gas Private Key, Seed Phrase, and Ledger transactions. The initial
  value is a read-only preview of the pending RPC nonce plus WalletChan's
  rapid-send cache; opening the screen does not reserve it. Confirm sends the
  reviewed value to the matching local/Ledger execution path, which validates
  and reserves that exact nonce before signing. The signed nonce is persisted
  into transaction history so Transaction details can show it at the bottom of
  Advanced details after gas diagnostics. Bankr, impersonator,
  force-inclusion, and fee-token UserOperation paths neither show nor accept
  this transaction-nonce override.
- Submission errors and unavailable asset previews expose footer Retry for all
  account types. It reads the existing `getPendingTransaction` route first, then
  refreshes gas, simulation, fee-token quote, and nonce review. Confirm stays
  loading during refresh and requires a fresh user click. Missing/consumed
  requests stay blocked with an Activity hint; retry never signs or resubmits.
- User clicks Confirm or Reject
- Closing popup does NOT cancel transaction (persisted)

#### Address Labels

The "to" address displays labels fetched from eth.sh API:

```typescript
const response = await fetch(
  `https://eth.sh/api/labels/${tx.to}?chainId=${tx.chainId}`,
);
const labels = await response.json();
// Displays as badges below the address (e.g., "Uniswap V3: Router")
```

#### Multiple Transaction Handling

When multiple transactions are pending:

- **Navigation**: Arrow buttons (`<` `>`) to switch between transactions
- **Counter**: Badge showing position (e.g., "2/2")
- **Reject All**: Button to reject all pending transactions at once
- **Header Layout**: Back arrow (left) | "Tx Request < 2/2 >" (center) | "Reject All" (right)

Each transaction maintains its own storage-based result channel (`txResult:{txId}`) — rejecting/confirming one transaction only affects that specific dapp's request.

### 7. Background Submits to Bankr API

`src/chrome/bankr/submission.ts`:

- POST to `https://api.bankr.bot/wallet/submit` with transaction object and `waitForConfirmation: true`
- Synchronous response — returns tx hash directly (no polling needed)
- Value converted from hex to decimal string (wei)
- Drops dapp-provided gas params on this path because Bankr manages gas server-side; gas overrides apply only to local-signing PK/Seed accounts

### 8. Result Returned to Dapp

- Transaction hash returned directly from `/wallet/submit` response
- Background writes result to `chrome.storage.local` under key `txResult:{txId}` (via `writeResultToStorage`)
- Content script's `chrome.storage.onChanged` listener picks up the result and forwards it to the inpage provider
- Dapp receives the tx hash from `eth_sendTransaction`
- Content script removes the `txResult:{txId}` key after reading

## Async Transaction Confirmation

When a user confirms a transaction, the extension uses an async flow that allows the popup to close immediately while processing continues in the background.

### Flow Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                     Async Transaction Confirmation Flow                      │
│                                                                             │
│  1. User clicks "Confirm" in popup/sidepanel                                │
│  2. Popup sends "confirmTransactionAsync" to background                     │
│  3. Background immediately responds with { success: true }                  │
│  4. Popup behavior:                                                         │
│     - Sidepanel: Navigate back to main view immediately                     │
│     - Popup: Show success animation, then close after 1 second              │
│  5. Background processes transaction in parallel:                           │
│     a. Adds to history with status: "processing"                            │
│     b. Calls Bankr API and polls for result                                 │
│     c. On success: Updates history, shows notification,                     │
│        writes result to chrome.storage.local (txResult:{txId})              │
│     d. On failure: Updates history with error, shows notification,          │
│        writes error to chrome.storage.local (txResult:{txId})               │
│  6. Content script picks up result from storage.onChanged listener          │
│     and forwards to the dapp                                                │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Success Animation (Popup Mode Only)

When confirming a transaction in popup mode, a full-screen success animation is shown:

```typescript
// Animation keyframes
const scaleIn = keyframes`
  0% { transform: scale(0); opacity: 0; }
  50% { transform: scale(1.2); }
  100% { transform: scale(1); opacity: 1; }
`;

const checkmarkDraw = keyframes`
  0% { stroke-dashoffset: 50; }
  100% { stroke-dashoffset: 0; }
`;
```

The animation shows:

- Green circular badge with animated checkmark
- "Transaction Sent" heading
- "Your transaction has been submitted" subtext
- Auto-closes popup after 1 second

Sidepanel and fullscreen confirmation views return to Activity after submission.
`app/hooks/useResolvedTransactionNavigation.ts` also reconciles the selected
transaction against the pending queue and cross-dapp batch in one local storage
read on mount, storage changes, focus, and visibility restoration. If the request
moved into the batch (including when adding a revoke), review continues there.
A request resolved in another renderer follows the existing confirmation
navigation callback, with Activity selection taking precedence over earlier
Assets selections. Read failures do
not imply resolution, and disposed/stale reads cannot navigate a newer review.
Popup success animations retain their existing lifecycle.

For cross-dapp batches in the side panel and fullscreen, software accounts
open Activity as soon as the confirmation message is dispatched. Activity
shows a temporary preparation row until the worker writes matching history
or replies. The worker still owns validation, signing, broadcast, and dapp
results. A retained draft becomes reviewable again after a failed attempt.
GridPlus keeps the device prompt on screen.

### Receipt Polling & Flashblocks

After a tx is broadcast, `txReceiptPoller.startReceiptPolling(txId, txHash, chainId)` polls `eth_getTransactionReceipt` until a receipt is found or 15 minutes have passed since the hash became pending.
The deadline uses the gas tank broadcast timestamp, the persisted `pendingSince`,
or the creation time for legacy records. Restarting does not extend it.
At the deadline or the first check after it, the wallet makes one final receipt
lookup. Without a receipt, including when the RPC is unavailable, the wallet
marks the row dropped locally and stops automatic polling. This timeout does
not prove eviction or prevent later inclusion. Check the explorer before retrying.

Polling starts at two seconds and backs off by 1.5× up to 30 seconds. OP Stack force-inclusion L2 hashes are derived from the confirmed L1 deposit rather than broadcast into the L2 mempool, so a missing `eth_getTransactionByHash` result is expected during derivation and is never classified as a mempool drop. Those hashes receive a 15-minute polling window around the expected 1-10 minute inclusion delay. The fee-bearing L1 deposit receipt is projected into the transaction's existing `gasData` history field as soon as it confirms; derived L2 finalization preserves that record instead of replacing it with the zero-cost L2 deposit receipt. Startup recovery backfills the L1 gas record for older successful force-inclusion entries as well as reopening entries incorrectly terminalized by the former 60-second mempool heuristic.

Local PK/seed broadcasts are prepared and signed exactly once. The transaction
hash is derived from those serialized bytes before the RPC effect. A transport
timeout/disconnect after `eth_sendRawTransaction` is therefore an ambiguous
success, not a definite failure: history stores the deterministic hash plus
`broadcastUncertain: true`. Repeated `eth_getTransactionByHash` misses cannot
classify that row as dropped before the deadline unless an RPC first observes the hash; a receipt or
observed transaction clears the marker. This prevents a user retry from
executing the same approved intent again at a different nonce.

Ordinary PK/seed/Ledger/Trezor history records persist the exact signed nonce. If both
receipt and transaction lookup miss, a configured-RPC `latest` account nonce
strictly greater than that stored nonce proves the transaction can no longer
land and terminalizes it immediately as `dropped`. Otherwise the conservative
60-second / three-observation fallback remains. A mined Cancel or Speed Up
receipt also marks its exact still-pending replacement chain `dropped`
immediately. Dropped
is a distinct history status from `failed`, which remains reserved for signing,
broadcast, or onchain execution failures.

For dapp, WalletConnect, cross-dapp, and force-inclusion local paths,
`prepareSignAndBroadcastTransaction` invokes an async `beforeBroadcast` hook
after RPC preparation and local signing, immediately before the raw send. The
hook re-resolves the pinned account and performs the final transport
authorization/epoch commit before beginning the effect lease. A navigation,
permission revoke, WalletConnect disconnect, account removal, or wallet reset
during transaction preparation therefore discards the signed bytes without
broadcasting them. The shared wallet-secret operation lock is held across
preparation, this final check, and the raw send, so account removal/conversion,
session termination, password change, and reset cannot interleave in the
validation-to-send gap.

Chains marked with `supportsFlashblocks: true` in `CHAIN_REGISTRY` (Base, Unichain, Optimism) get an additional **fast phase**: 250ms polling for the first ~5s before the standard schedule kicks in. This delivers ~250ms user-perceived confirmation. The default RPCs for all three (`mainnet.base.org`, `mainnet.unichain.org`, `mainnet.optimism.io`) are already Flashblocks-aware — `eth_getTransactionReceipt` resolves at Flashblock pace without any URL change. Premium providers (Alchemy, QuickNode, Chainstack) also serve Flashblocks data. On a non-Flashblocks-aware RPC the fast phase is harmless polling overhead — the receipt arrives at the normal ~2s mark and the loop transitions to standard backoff.

To enable Flashblocks for another chain, set `supportsFlashblocks: true` on its `CHAIN_REGISTRY` entry. The `FLASHBLOCKS_CHAIN_IDS` set auto-derives, no other code changes required.

### Sync Send (EIP-7966)

Chains marked with `supportsSyncSend: true` (MegaETH today) skip the receipt poller entirely on local-signed (PK/Seed) txs. `signAndBroadcastTransaction` in `localSigner.ts` signs the tx locally, then posts `eth_sendRawTransactionSync` directly to the RPC — the response is the **full receipt** in a single round trip (~100ms on MegaETH). The receipt is written directly to tx history via `applyReceiptToHistory()` in `forceInclusion/receiptPoller.ts`, no polling.

To avoid an intermediate "pending" flash on the activity tab, all three broadcast call sites (`processLocalTransactionInBackground` in `transactions/localExecution.ts`, `broadcastSwapTxLocal`, and the batch broadcast loop in `batch/batchSequentialExecution.ts`) branch on `result.receipt`: when present, jump straight to the final state via `applyReceiptToHistory`; otherwise mark the tx as `pending` and start the poller. The history's `txHash` field is now also written by `applyReceiptToHistory` so the sync-send path doesn't need a placeholder write.

**MegaETH RPC quirk:** EIP-7966 specifies the `timeout` param as a hex-encoded Quantity (`"0x1388"` for 5000ms), and viem's `sendRawTransactionSync` follows the spec via `numberToHex(timeout)`. MegaETH's RPC rejects this with `Invalid params: timeout must be a positive number` and only accepts a plain integer. We bypass viem's wrapper and call `client.request({ method: "eth_sendRawTransactionSync", params: [serialized, 5000] })` directly. The receipt comes back in raw RPC shape (status `"0x1"`/`"0x0"`, hex bigints) which `applyReceiptToHistory` already normalizes for both viem-formatted and raw receipts.

If the sync call throws or times out (5s), the broadcaster retries the **same
serialized transaction bytes** through `eth_sendRawTransaction`; it never
re-prepares or re-signs. If that fallback response is also lost, the
deterministic local hash is persisted under the ambiguity rules above and
receipt polling continues.

The same path covers ERC-5792 batched txs because the ERC-7821 wrapper is itself a single signed tx. For PK/SP EIP-7702 wrappers, inner `Call.value` amounts stay encoded and visible to the user, but the signed outer EOA self-call uses `value: 0x0` to avoid a redundant native transfer to self. Bankr-API accounts are unaffected (MegaETH is `isBankrSupported: false`).

### Post-confirm Asset Changes Extraction

After a tx confirms successfully, the receipt path fires-and-forgets `extractAndStoreAssetChanges` through the stable `chrome/assetChangesExtractor.ts` facade. The implementation is split under `chrome/history/`: pure ERC-20/ERC-721/ERC-1155 Transfer-log parsing, bounded receipt/balance RPC helpers, asset-change assembly, recent-token/history persistence, and delayed receipt/backfill policy are independently auditable (see `chrome/history/README.md`). Most txs flow through `applyReceiptToHistory` (in `forceInclusion/receiptPoller.ts`). Bankr direct-success paths (`transactions/bankrProcessing.ts`, `transactions/swaps/bankrLeg.ts`, `batch/batchBankrExecution.ts`, and `crossDappBatch/completion.ts`) use the stable `receiptEnrichment.ts` facade to retry `eth_getTransactionReceipt` asynchronously, because Bankr can return `success` before the user's configured RPC has indexed the receipt. For ERC-5792 responses, an immediately available raw receipt is converted to the sanitized `BundleReceipt` shape before storing it for `wallet_getCallsStatus`, while the raw receipt is kept for internal extraction. `TxDetailModal` also sends the extension-only `backfillAssetChanges` message when a confirmed history entry has a `txHash` but no current-version `assetChanges`, so old entries, legacy ERC-20-only snapshots, and service-worker-interrupted retries can repair themselves on open. The extractor:

1. Decodes the receipt's `logs[]` for ERC-20 `Transfer(from, to, amount)` events (topic0 = `0xddf252ad…`, exactly 3 topics — ERC-721 logs have 4 and are skipped naturally) where the lowercased `from` OR `to` matches the sender. Internal pool routing is filtered out.
2. Resolves `symbol/decimals/logoUrl` per unique token via `tokenMetadata.ts`, which shares swap-list, Bungee-list, watched-asset, and hardcoded-logo fallbacks.
3. Computes the sender's pure native-value flow as `balance(blockNumber) - balance(blockNumber-1) + gasCost`, where `gasCost = gasUsed * effectiveGasPrice + (l1Fee || 0)`. The historical-balance call retries up to 3× with 2s backoff to absorb load-balanced RPCs that briefly don't yet know about `blockNumber-1`; if it never resolves, `nativeDelta` is left undefined and the modal silently hides the row. For chains marked `supportsFlashblocks`, receipt-derived history first waits for one following block and verifies that a refreshed receipt's `blockHash` matches the canonical block before using its fee fields. This prevents a preconfirmed L1-fee estimate from surviving as a false native transfer. Opening Transaction details queues one reconciliation per mounted Flashblocks entry, including already-enriched history, so older gas/native snapshots are repaired from the same settled receipt; ordinary-chain snapshots remain immutable.
4. Attempts to seed `recentlyReceivedTokens` (5-minute TTL cache) for every inbound ERC-20 so `loadPortfolioTokenCatalog` (`chrome/portfolio/tokenCatalog.ts`) can inject a synthetic stub into the portfolio before the upstream portfolio API has re-indexed. This happens before the tx-history broadcast when storage succeeds, so Holdings can merge the stub immediately. A seed failure is logged but must not block writing `assetChanges`. The on-chain balance multicall in `TokenHoldings` overwrites balance with the live value; CoinGecko/GeckoTerminal backfills price while `tokenMetadata.ts` backfills any missing symbol/logo.
5. Decodes ERC-721 `Transfer` plus ERC-1155 `TransferSingle`/`TransferBatch` and persists only immutable transfer identity: contract, token ID, standard, amount, direction, and counterparty. NFT token URI, image, and display metadata are never durable history.
6. Writes the versioned `AssetChangeRecord` onto the existing history entry. Missing versions remain readable and are lazily re-enriched. If detailed transfer persistence fails, a best-effort `detailsIncomplete` marker preserves the settled summary without changing transaction success.

For native-flow reconciliation, direct transactions add the sender's outer
transaction gas back to the block-to-block balance delta. USDC-funded ERC-4337
history rows do not: the Pimlico bundler paid that outer gas, so adding its
receipt gas to the wallet's unchanged ETH balance would fabricate an inbound
ETH transfer. Initial extraction, receipt retries, and Activity backfill all
derive this distinction from `feePaymentToken`.

For native-flow reconciliation, direct transactions add the sender's outer
transaction gas back to the block-to-block balance delta. USDC-funded ERC-4337
history rows do not: the Pimlico bundler paid that outer gas, so adding its
receipt gas to the wallet's unchanged ETH balance would fabricate an inbound
ETH transfer. Initial extraction, receipt retries, and Activity backfill all
derive this distinction from `feePaymentToken`.

**Bridge destination leg.** When `bridgeStatusPoller.checkAndApplyStatus` sees a destination `txHash` arrive for the first time (`!priorEntry?.bridge?.destinationTxHash`), it fires `extractAndStoreDestinationAssetChanges` against the destination chain's RPC (resolved via `getRpcUrl`). Same decoder, `payerForGas: false` (the receiver didn't pay gas on the dest chain), written to `destAssetChanges`. The modal renders a second `AssetChangesCard` titled "On {destChainName}".

**Refresh wiring.** `updateTxInHistory()` broadcasts only `{ txId, ownerAddress, chainId, changedKeys }`; it never copies the history record or transfer arrays through runtime messaging. Activity refreshes the changed row with `getTxHistoryItem`. Holdings uses the compact identity/change fields for its delayed refresh policy.

**Durable history and lazy details.** IndexedDB database `walletchan-history` stores compact transaction summaries separately from ERC-20/NFT transfer rows. The first history access idempotently imports the released `chrome.storage.local.txHistory` array, then removes that legacy key only after all valid records commit. Settled rows omit full calldata and retain only the selector; NFT rows omit token URI, image, collection, symbol, and token name. Activity uses 30-row indexed cursor pages and an intersection sentinel for automatic loading. Retention keeps at most 1,000 settled entries per account/network and 50 MiB overall, without evicting processing/pending recovery rows. Transaction Details fetches calldata by stored transaction hash through the configured RPC and validates hash/from/to before using it. NFT display metadata is resolved through the configured RPC at the receipt block with latest-state fallback and a 24-hour, 500-entry, 10 MiB best-effort display cache; raw token URI is never sent to the renderer or stored.

Holdings keeps successful RPC balance reads (including zero-balance tombstones) authoritative across subsequent API revalidations. A lagging portfolio response may update token metadata and price, but it cannot overwrite a verified balance or resurrect a token that RPC already reported as zero. Failed per-token RPC reads are never marked authoritative, so a transient RPC error cannot freeze an API fallback as an onchain value. The same overlay is applied to the fast API paint and the detached enrichment pass, preventing either async stage from causing post-confirm balance flicker.

**Failure surface.** Both extraction paths are wrapped in try/catch + `console.warn`. A failing RPC, malformed receipt, or transient storage error must never block the confirmation notification (source path) or the bridge state machine (destination path).

### Per-chain gas buffer

All chains add a 20% buffer on top of `eth_estimateGas` to absorb state changes between estimate and inclusion. The buffer can be overridden per-chain via `gasBufferPct` on the registry entry (default 20). No chain currently overrides it.

### Non-standard gas models (MegaETH)

Some chains use gas accounting that differs from standard EVM. MegaETH uses a [dual gas model](https://github.com/megaeth-labs/mega-evm/blob/main/docs/DUAL_GAS_MODEL.md) — compute gas and storage gas tracked separately, plus SSTORE bucket multipliers that scale storage cost. Locally-computed gas values (dapp-provided, GAS-opcode-based simulation tricks) miss the storage component and systematically under-estimate, causing OOG reverts on storage-heavy ops like ERC20 approve.

Chains with `usesNonStandardGasModel: true` on the registry entry get three behavioral changes that all defer gas computation to the chain's own `eth_estimateGas` (which knows its model and is accurate):

1. **Intake strip** (`transactions/requestIntake.ts` `handleTransactionRequest`): the dapp's `tx.gas` field is removed before storing as a pending request. All downstream code (UI estimation, signing) sees `gas: undefined` and re-estimates via the chain.
2. **Single-tx UI estimation** (`gasEstimation.ts`): `dappGas` is forced to `null` so the standard `eth_estimateGas + 20% buffer` path always runs.
3. **Batch UI estimation** (`batchGasEstimation.ts`): tier 1 (`eth_simulateV1`) and tier 2 (TxSimulator bytecode injection via state override) are skipped. Tier 2 in particular counts gas via the GAS opcode, which only sees compute gas — wrong on dual-model chains. Falls through to tier 3's per-call `eth_estimateGas`. For dependent calls (e.g., swap-after-approve) where the prior call hasn't been broadcast yet, the per-call estimate fails and tier 3's `DEPENDENT_CALL_GAS_LIMIT` (500k) fallback kicks in with `fallbackUsed: true` flagged to the UI.

Fee fields (`maxFeePerGas`, `maxPriorityFeePerGas`, `gasPrice`) are still honored — under-priced fees only delay inclusion, they don't cause reverts.

MegaETH is the only chain with this flag set today.
