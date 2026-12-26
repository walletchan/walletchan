# Notifications, history and export

## Browser Notifications

The extension uses Chrome's Notifications API to alert users when transactions complete while the popup/sidepanel is closed.

### Notification Types

| Event                 | Title                   | Message                                          |
| --------------------- | ----------------------- | ------------------------------------------------ |
| Transaction Confirmed | "Transaction Confirmed" | "Your transaction on {chainName} was successful" |
| Transaction Failed    | "Transaction Failed"    | "Error: {errorMessage}"                          |
| Dapp Chain Switch     | "Switched to {chainName}" | "{origin} switched WalletChan network"         |

**See**: `src/chrome/transactions/notification.ts` -> `showNotification()` for the shared
helper and `src/chrome/background/chainPromptRouter.ts` plus
`background/chainSwitchNotification.ts` for dapp-initiated chain switch
notifications. Chain switch notifications pass the
resolved local chain icon as `iconUrl` when one is available, and fall back to
the WalletChan icon if Chrome rejects the asset.

### macOS Permissions Note

On macOS, Chrome notifications require explicit permission in System Preferences:

- **System Preferences → Notifications → Google Chrome → Allow Notifications**

Without this permission, `chrome.notifications.create()` will execute without error but no notification will appear.

### Manifest Permission

The `"notifications"` permission is required in `manifest.json`.

## Transaction History

Completed transactions (confirmed or failed) are stored persistently and displayed on the homepage.

### Data Model

**See**: `src/chrome/history/types.ts` for the released `CompletedTransaction` interface and `TxStatus` type; `src/chrome/txHistoryStorage.ts` remains the compatibility import path. Each entry tracks the transaction params, origin, chain, status (processing/success/failed), timestamps, and result (txHash or error).

Optional `note` text belongs to the history row. The wallet UI saves review notes
by request ID in session storage. Each submitted row snapshots its request note
on first insert, including separate calls and cross-dapp submissions. Later
edits update only that row and Activity JSON includes the note. Neither the
signing payload nor the dapp response includes it. Older rows need no migration.

Swap and bridge reviews keep the same draft across quote refreshes. When execution
creates new IDs, the worker attaches the note to the resulting swap or bridge
history entry. Separate token approval rows keep their own notes.

Activity search runs locally within the selected account, network and view.
All query words must match the same row, across fields including the displayed
action, site, tokens, network, status, addresses, hash and full note. The list
shows skeleton rows while it scans compact history pages for the next set of
matches. Changing the query or dates discards outstanding results.
Public transactions and Safe proposals use their displayed local day for
inclusive From and Through filters. Either bound can be omitted. The range
resets when leaving Activity and does not filter signatures.

Grouped Send entries share a stack of up to three token logos across Activity and
transaction details. The Activity subtitle and summary list token symbols
in send order. Older entries use available
local receipt data, with a coin icon when token information is missing.

Additional fields populated after transaction submission:

- `accountType` — `"bankr" | "privateKey" | "seedPhrase"` — which account type submitted the tx
- `functionName` — Human-readable function name extracted from decoded calldata (see Function Name Resolution below)
- `rescueMeta` — one guided Rescue funds row per dispatched chain and hash under the source account. The payer covers gas. Receipt polling reconciles pending or uncertain submissions. Details show observed balance changes and keep any remaining selections separate. Sponsored dapp and swap requests retain their own Activity entries.
- `sponsoredMeta` — the payer and original calldata digest on a sponsored transaction. Explicit forwarding adds the reviewed assets and recipient to the same row. Activity shows the forwarding status and token symbols. Transaction details groups matching outflows under Forwarded tokens and keeps other transfers visible. A failed or dropped request shows Not forwarded.
- `batchCallOrigins` — optional `{ origin, favicon }[]` captured for cross-dapp batch history entries. It aligns one-to-one with the encoded ERC-7821 calls so TxDetailModal can render each contributing dapp in the decoded call list; old entries fall back to the batch-level `origin/favicon`.
- `privacyRagequitMeta` — optional public `{version: 1}` classification marker
  for a Privacy Pools public exit. It carries no operation ID, commitment,
  label, proof, or recovery material and keeps the row in Private Activity.
- `gasData` — Gas fee breakdown fetched asynchronously after tx confirms (see Gas Data Fetching below)
- `clearSignedMeta.tokenDecimals` — optional additive precision snapshot used
  by Activity to distinguish exact base-unit values from merely small decimal
  values. Older entries fall back to receipt transfer metadata or known native
  chain metadata and remain compatible when precision cannot be proven.

#### GasData Interface

```typescript
interface GasData {
  gasUsed: string; // decimal string
  gasLimit: string; // decimal string
  effectiveGasPrice: string; // decimal string (wei)
  feeSource?: "forceInclusionL1"; // authoritative paid L1 deposit fee
  // OP Stack L2 only (Base 8453, Unichain 130)
  l1Fee?: string; // decimal string (wei)
  l1GasUsed?: string; // decimal string
  l1GasPrice?: string; // decimal string (wei)
}
```

#### Function Name Resolution

Function names are resolved via a two-phase approach:

**Phase 1 (UI-driven)**: `TransactionConfirmation` decodes calldata locally via `CalldataDecoder`. If decoded, the `functionName` is passed in the confirmation message to background.

**Phase 2 (Background fallback)**: If the UI didn't provide a function name, `lookupFunctionName()` runs after tx submission and queries:

1. Sourcify 4byte API (`https://api.4byte.sourcify.dev/signature-database/v1/lookup`)
2. 4byte.directory (`https://www.4byte.directory/api/v1/signatures/`) as fallback

The resolved name is stored in tx history via `updateTxInHistory()`.

#### Gas Data Fetching

Gas data is not available at confirmation time (tx hasn't been mined). It's fetched asynchronously:

1. **After tx success**: `fetchAndStoreGasData()` in `transactions/displayMetadata.ts` runs fire-and-forget, calling `eth_getTransactionByHash` (gasLimit) and `eth_getTransactionReceipt` (gasUsed, effectiveGasPrice). For OP Stack L2s (Base 8453, Unichain 130), L1 fee fields (`l1Fee`, `l1GasUsed`, `l1GasPrice`) are extracted from the receipt. Flashblocks-capable chains pass through the shared sealed-receipt gate before gas data is persisted; transaction, batch, and receipt-polling paths share the same receipt projection, and Transaction details reconciliation updates cached gas data alongside asset changes. Force inclusion is the exception: its paid L1 deposit receipt is tagged with `feeSource: "forceInclusionL1"`, and the history repository preserves it against every later untagged L2 gas enrichment while still accepting asset-change updates.
2. **On-demand in TxDetailModal**: For older transactions missing `gasData`, the modal fetches directly via RPC when opened.
3. **Graceful degradation**: Errors are silently ignored (non-critical data).

### Storage Functions

`history/repository.ts` owns reads, adds, updates, and the shared mutation lock.
`history/database.ts` owns IndexedDB migration, paging, and retention. `history/maintenance.ts` owns stale
processing cleanup and full/per-address deletion. The root facade re-exports
their functions without wrappers so existing callers retain export identity.

| Function                           | Description                               |
| ---------------------------------- | ----------------------------------------- |
| `getTxHistory()`                   | Compatibility/recovery compact read       |
| `getTxHistoryPage(options)`        | Get a 30-row indexed cursor page           |
| `getTxById(txId)`                  | Hydrate one row with its transfer records  |
| `addTxToHistory(tx)`               | Add new entry with "processing" status    |
| `updateTxInHistory(txId, updates)` | Update status, txHash, error, completedAt |
| `clearTxHistory()`                 | Remove all history entries                |

### Storage Details

- **Database**: IndexedDB `walletchan-history`
- **Stores**: `transactions`, `assetTransfers`
- **Retention**: 1,000 settled entries per account/network; 50 MiB overall
- **Sort order**: Newest first (by `createdAt`)

### Chrome Storage RMW Locks

Any helper that reads a `chrome.storage` array/map/object, mutates it, and
writes the full value back must serialize that key through
the stable `src/chrome/storageLock.ts` facade. `storage/lock.ts` owns the one
shared in-process queue. Use a lock key that includes the storage area and
storage key (for example `local:pendingTxRequests` or `local:tabAccounts`) so
unrelated stores can still write in parallel while same-key read-modify-write
operations cannot clobber each other.

This applies to pending request queues (`pendingTxRequests`,
`pendingSignatureRequests`, `pendingBatchTxRequests`,
`pendingWatchAssetRequests`, `pendingAddChainRequests`,
`walletConnectPendingRequests`), account metadata (`accounts`, `tabAccounts`,
`seedGroups`), `customTokens`, `networksInfo`, `txHistory`, `bundleStatuses`,
and `pendingBridges`. Because popup pages and the background are separate JS
contexts, `customTokens` and `networksInfo` mutations are routed through
background messages (`addCustomToken`, `updateCustomToken`,
`removeCustomToken`; `addNetwork`, `updateNetwork`, `setNetworkHidden`,
`deleteNetwork`, `confirmAddChain`) so all writes share the service worker's
lock instance.

Durable provider results use the stable `storageResultWaiter.ts` facade over
`storage/resultWaiter.ts`. The listener reads `chrome.storage.local`, removes
the exact result key after settlement, and retries an expiry handshake only for
bounded non-prompt operations. Every user-review request passes a null timeout
and remains subscribed until an explicit confirm, reject, authorization
revocation, session termination, account removal, or reset path publishes a
durable result. Bounded read-only operations retain their ordinary
`Request timed out` error.

### UI Component

`src/components/TxStatusList.tsx` displays the transaction history:

- **Default view**: 5 most recent transactions
- **Expandable**: Show/hide older transactions
- **Empty state**: "No recent transactions" message
- **Account filtering**: Only shows transactions from the currently selected account (filtered by `tx.from` address)

Each transaction card shows:

- Origin favicon and hostname (or function name if available)
- Chain badge with icon
- Status badge:
  - **Processing**: Blue badge with spinner
  - **Confirmed**: Green badge with checkmark, explorer link
  - **Failed**: Red badge with warning icon, error message
- Relative timestamp ("Just now", "5m ago", "2h ago")

**Clickable detail**: Clicking a completed transaction card opens `TxDetailModal`, which shows:

- Status badge, chain info, and explorer link
- Function name (if decoded)
- From/To addresses with `AddressParam` (ENS/Basename/WNS/GNS/Mega resolution, labels, copy + explorer links)
- Value in ETH
- Gas fee breakdown: total fee, gas price (Gwei), gas limit & usage with percentage
- **OP Stack L2 breakdown** (Base, Unichain): separate L2 fees, L1 fees, L1 gas price, L1 gas used
- Calldata decoder (reuses `CalldataDecoder` component)
- Contract deployment detection
- Error display for failed transactions

### Real-time Updates

The component listens for `txHistoryUpdated` messages to refresh automatically:

```typescript
chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "txHistoryUpdated") {
    chrome.runtime.sendMessage({ type: "getTxHistory" }, (result) => {
      setHistory(result || []);
    });
  }
});
```

### Clear History

Settings → Data and privacy has separate entries for clearing transaction and
signature history. Both use the same account checklist. The confirmation dialog
names the history type and account scope, with initial focus on Cancel.


## ERC-5792 Bundle Status Storage

ERC-5792 orchestration continues to enter through the stable
`batchTxHandlers.ts` import path. Deterministic ERC-7821 encoding is isolated in
`batch/batchTxEncoding.ts`, including native-value canonicalization, exact plain-mode
calldata construction, contract-creation rejection, the payload-bearing EOA
self-call recursion guard, and EIP-7702 outer-value omission. The module has no
wallet state or side effects; the compatibility facade re-exports its original
function identities so UI, Bankr, local-signing, cross-dapp, and force-inclusion
callers remain unchanged.
Pending bundle rejection/call editing and origin-scoped status lookup/explorer
opening are isolated in `batch/batchRequestStatusHandlers.ts`; it operates on the
existing `pendingBatchTxRequests`, `bundleStatuses`, and durable result records
without changing any storage shape.
`batch/batchRequestIntake.ts` owns the injected and WalletConnect
`wallet_sendCalls` queue operation. It acknowledges the bundle id only after
both the pending request and initial bundle status are durable and the pinned
transport authorization is still current; failures remove either partial
record before publishing the exact error acknowledgement.
Atomic PK/seed execution is isolated in `batch/batchAtomic7702Execution.ts`:
it performs delegate revalidation, optional guarded EIP-7702 authorization,
the single signed ERC-7821 broadcast, and receipt/status publication while
`batchLocalCoordinator.ts` supplies the final pinned-request authorization and
completion callbacks. `batchCapabilities.ts` owns exact-address capability
advertisement; `batchSingleExecution.ts` owns the one-call shortcut;
`batchCompletionTracking.ts` mirrors terminal transaction history to bundle
status. `batchTxHandlers.ts` remains export-only.

User-assembled multi-origin batches enter through the export-only
`crossDappBatchHandlers.ts` facade and live under `crossDappBatch/`.
`storage.ts` preserves the single `crossDappBatch` key and released entry
schema. `intake.ts` persists a pinned transaction or complete
`wallet_sendCalls` sibling group before removing its source prompt;
`staging.ts` routes edit/remove/reject outcomes by source kind.
`lifecycle.ts` groups distinct sources, captures injected/WalletConnect epochs,
and removes unauthorized staging before terminal publication.
`confirmation.ts` acquires duplicate-confirm exclusion before asynchronous
reads, validates the stored account/from/chain lock, encodes the reviewed calls,
and composes either `bankr.ts` or `local.ts`. Both signer paths re-resolve the
exact account and perform the final transport/epoch commit at their irreversible
effect boundary. Token-funded confirmation instead composes
`feePayment.ts`/`feePaymentCompletion.ts`: the former owns exact quote
consumption and sign-once submission, while the latter requires verified
EntryPoint finality. `resultRoute.ts` retains only bounded public source IDs so
restart recovery can fan out the real transaction hash. `completion.ts` fans
one shared hash or failure to transaction results and ERC-5792 bundle statuses
independently and owns delayed receipt mirroring.

`bundleStatuses` is stored as a single array in `chrome.storage.local` and is
read by `wallet_getCallsStatus`. The stable `bundleStatusStorage.ts` facade
delegates to `batch/bundleStatusStorage.ts`, which serializes
`saveBundleStatus`, `updateBundleStatus`, and cleanup writes with an in-process
lock so concurrent read-modify-write operations cannot clobber each other. This
is required for cross-dapp batches where one confirmed onchain transaction fans
out terminal status updates to multiple source `wallet_sendCalls` bundle IDs.

### Signed message history and activity export

`chrome/signatureHistory/` owns encrypted off-chain signing history. The shared
`walletchan-history` database upgrades additively to v4 with `signatures`,
`signatureAccounts` and `signatureState` stores; existing transaction and transfer rows are preserved.
Generic private-key/seed, Bankr and shared Ledger/Trezor confirmation handlers
prepare exact signed-content records after signing, then commit inside the final
wallet-secret release check. Account/hardware bindings and external typed-data
policy are checked before writing, with origin/topic/credential authority checked
before and after the write. Session-key/epoch checks reject lock or auth changes.
Failed/cancelled/discarded signatures do not leave successful history records.
The existing pending-request effect lease remains held through recording/release.
A record means the signature was created and authorized for release, not that a
dapp received it; MV3 termination between record and result publication cannot
prove delivery. The history is not a provider-response recovery outbox.

Safe owner approval records are attributed to the actual signing owner. ERC-7715
grant commits, sponsored ERC-3009 release and fee-paid UserOperation broadcast
also record exact typed-data projections in their owning boundaries. Ordinary
transaction envelopes/EIP-7702 transaction authorizations stay in transaction
history. Externally created remote-agent signatures are unobservable.

The history-only encryption codec bounds plaintext at 2 MiB, covering accepted
Unicode messages without changing shared secret decryption limits or the stored
AES-GCM envelope. Existing small rows remain readable without migration.
The general vault key encrypts signature content (including origin/message) and
shared account metadata. A signature keeps an account ID reference; address/type
are hydrated from one encrypted account record. Encrypted ID/reference/time and
account ID/address are bound to public indexes on read. Metadata is decrypted once
per account per read. No released signature format predates this feature.
Raw returned signature bytes are never added. Writes are idempotent by operation
ID, retain 10,000 rows / 25 MiB, and record prune count and recording start.
Explicit signature clear preserves coverage state; wallet reset clears all three
signature stores independently of transaction-history clearing.

Settings uses `getActivityHistorySummary` to count indexed transactions plus matching
Safe proposals for the export filters. This route and `getSignatureHistory`,
`clearSignatureHistory` and `exportActivity` are wallet-UI-only,
are composed through the status router and fail closed while locked. JSON export
uses account/date filters, schema v2 with `accounts[accountId]` containing
address/type once and nested signatures, plus explicit transaction fields;
it excludes full calldata, raw transactions, authorization lists and credentials.
The public Activity wrapper retains the transaction ledger while switching to
Signatures. Settings → Data and privacy → Activity History owns JSON download
and confirmed clearing. Tests: `tests/signatureHistory/repository.test.ts`, the
all-signer confirmation suite, and `scripts/signature-history-qa.mjs`.

History reads/clear use the shared cold-session restoration primitive only when
the general vault-key capability is absent. Export obtains this through the
history read, then captures its final session epoch/key. Restoration never
bypasses manual lock, expiry or factor policy.

Exports also include a `safeTransactions` array of local/imported Safe proposal
metadata so Safe Activity is covered independently of the gas-paying EOA history.
It excludes collected signatures and full call data and filters by Safe address.


Signature pruning/clear/discard atomically remove unreferenced account metadata.
The existing 25 MiB retention budget includes shared metadata once per account;
individual signature rows remain independently writable and operation-idempotent.
