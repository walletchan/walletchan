# Swap and bridge requests

### Chart suggestions

Public Home checks the active tab against `lib/chartRoute.ts` when synced
`chartSwapSuggestions` is enabled (default). Pool pages use the isolated
content script to find a unique token explorer link labelled with the chart
symbol. DEXTools pair and slug pages use only the chart header logo path
to identify the chain and token, rejecting conflicting matches and pool IDs.
CoinGecko uses the first supported contract row with a matching full address.
CoinMarketCap uses its explorer chip, excluding migration notices. CMC DEX
token URLs provide the chain and contract directly.
Page data is untrusted. On identified networks the wallet checks code and
searches the catalog concurrently, requiring code before accepting the result.
Ambiguous URLs check enabled Ethereum, Base, Robinhood and BNB Chain RPCs
in parallel. Only if none match, a second parallel group checks Arbitrum,
HyperEVM, Monad, Ink and Polygon. Each group searches
the catalog only where code exists.
Only the contract goes to RPCs. The swap catalog supplies metadata with
symbol and decimals reads as fallback. Multiple matches within a group suppress the prompt.
Reopening the same tab and URL during the session can show the last suggestion
after rechecking page identity, including pool metadata and eligible RPCs.
A live lookup always runs. An early click waits for matching chain, address
and symbol. Navigation or dismissal invalidates pending work.
Swap opens the native pair with no amount or authorization. Dismissal lasts
for the current wallet surface and chart.

### Private swap submission

For same-chain swaps paid in native gas, WalletChan defaults to Flashbots
Protect on Ethereum and 48 Club on BNB Chain. Tap the RPC badge beside the gas fee to
open the shared Rescue drawer. Custom RPC saves a separate swap preference
for the active URL. Changing the read URL applies wallet-wide and clears
prior submission choices for the replaced URL. Private Mempool keeps the read
RPC. The worker checks the reviewed custom URL against the stored opt-in
before broadcasting. A failed private send never falls back to public RPC. Separate calls wait for a successful matching
receipt before continuing. Gas Tank refills retain their own prerequisite checks.

Bridges, token fee relayers, Bankr, WalletConnect, Safe proposals, Bunker,
Rescue and developer fork impersonation keep their existing submission paths.

### Native MAX

The form uses the full balance for indicative pricing. Direct wallet execution
prices the firm transaction before review. Swap and multi-token Send share
Send’s highest-tier gas reserve with 10% headroom. Paying fees in a token
removes the native gas reserve, while extra bridge payments still count.
Each rebuilt route is estimated again before review. If the reserve rises,
the wallet reduces the amount again, allowing up to two rebuilds before retry. Safe proposals,
Bunker and rescue transactions retain their separate fee handling.

### Wallet fee tiers

Price, executable swap and bridge requests read the executing account’s Base
vault shares without caching. The extension caches balances for display only.
The API uses BASE_RPC_URL or NEXT_PUBLIC_BASE_RPC_URL, then mainnet.base.org.
If both reads fail, pricing continues at Rookie with feeTierFallback set.
The extension shows this on review for charged routes. The shared tier table
sets the thresholds and basis points. Custom WCHAN routes are exempt.
SWAP_FEE_RECIPIENT and BUNGEE_FEE_RECIPIENT enable collection independently.
An empty recipient disables the corresponding fee.

### Swap API and token metadata

The Swap/Bridge form places price-impact warnings in the sticky action footer
above Review swap/bridge, using the shared `WarningAcknowledgementPopover`.
The comparison removes only the quoted WalletChan fee. Subtract input fees
from the input value or add output fees back to the net receive value for
this calculation only. Bridge routes expose `walletFee` per route. Older APIs
retain Socket fee details in `socketRoute`. Missing, ambiguous or excessive
fees leave the comparison unadjusted. Provider costs remain included.
The estimated USD comparison warns above 3% and uses
critical styling above 10%. Every displayed price-impact warning requires
the explicit checkbox before review preparation; both the disabled button and
the UI preparation handler enforce it. `useSwapPriceImpactDecision` resets
the checkbox/disclosure synchronously for quote, account, token pair, amount,
price, chain, slippage, loading, or picker changes, including A → B → A.
This is a renderer review gate, not signing authority. Missing token prices
still omit price-impact warnings. Confirmation independently reviews the firm
quote's sell and buy amounts and their USD values; it never reuses indicative
output valuation or acknowledgement. Every refreshed prepared request resets
this acknowledgement, including identical quote amounts. The confirmation
button and preparation hook's final submission handler both enforce the gate;
refresh, failed refresh, and cancellation invalidate old confirmation callbacks.
Safe swaps pass this same firm-quote review before creating the proposal, then
open the existing Safe approval screen for owner signing and execution.
Ledger and Trezor built-in swaps use sequential hardware transactions.
View-only accounts require the [explicit developer-RPC exception](./chains.md#runtime-chain-resolution).

Firm same-chain quotes use the earlier of the API's `reviewExpiresAt` (Unix
milliseconds) and 90 seconds from preparation. A missing deadline uses that
90-second limit. Approvals, MAX adjustments and multi-token groups retain
the earliest applicable deadline. Expiry requires a fresh quote and review.

Swap eligibility follows the exact chain IDs checked in 0x's **Swap and
Gasless APIs** table. `chainRegistry.ts` derives `ZEROX_SUPPORTED_CHAIN_IDS`
from built-in `isSwapSupported` flags, while the website price and quote
proxies share `api/swap/supportedChains.ts`. The separate 0x Cross-Chain API
table does not establish single-chain Swap API support. Mode is a built-in
network without swap support. Berachain (80094),
Mantle (5000), Sonic (146), and Scroll (534352) are also excluded from both
swap allowlists following 0x's September 21, 2026 deprecation. General
network support remains enabled.

`src/chrome/swapApi.ts` is an implementation-free compatibility facade over
the focused `chrome/swap/` domain. The split preserves its released exports,
query construction, error text, response ceilings, RPC fallbacks, storage keys,
TTLs, pinned-token precedence, and approval calldata. See
`chrome/swap/README.md` for ownership and effect flow.

Price and firm quote reads use the fixed WalletChan swap proxy through
`network/boundedHttp.ts`: GET only, redirects rejected, ambient credentials and
referrers omitted, a 15-second deadline, and a 2 MiB response ceiling. Token
catalog responses use the same deadline with a 2 MiB ceiling and a strict
10,000-entry runtime codec before cache or UI release; token-price responses use
10 seconds and 64 KiB. Invalid JSON and non-object top-level
responses retain distinct released errors, and remote error/reason strings are
truncated to 1,000 characters.

ERC-20 and Permit2 balance/allowance reads resolve only the extension's
configured chain RPC and use `network/rpcClient.ts` with an 8-second timeout and
no retries. A missing RPC or failed read retains the released zero fallback;
these helpers never sign or broadcast. Approval builders remain pure: standard
ERC-20 approval preserves the requested amount, while Permit2 clamps to
`uint160` and sets the released 30-day expiry.

Token metadata caches remain non-secret and behavior-compatible:
`tokenInfo:{chainId}:{lowercaseAddress}` and positive
`tokenLogo:{chainId}:{lowercaseAddress}` results use 30-day TTLs, while logo
misses use six hours and `swapTokenList:{chainId}` uses 24 hours. Pinned WalletChan
tokens merge at read time so canonical metadata wins without a cache migration.
Negative logo records carry a fallback version; older empty records created
before the deterministic external source are treated as stale immediately.
When the catalog has no ERC-20 logo, the extension asks the address-aware form
of `/api/swap/token-list`; the website verifies the deterministic external
token-icon PNG with a bounded HEAD request before returning its URL. This
fallback also feeds simulation rows, while NFT imagery stays on its separate
metadata path. Cache writes are best-effort; stale token lists remain the
offline fallback.

### Sequential hardware swaps and bridges

`transactions/swaps/hardwareDirect.ts` shares Ledger/Trezor orchestration while
reusing `signAndBroadcastLedgerTransaction` / `signAndBroadcastTrezorTransaction`.
`swapBatchPlan.ts` leaves both on the direct path: each approval, Permit2 setup,
and final swap/bridge call receives a fresh nonce, independent device approval,
and native-gas broadcast. Existing quote preparation and bridge receipt/status
tracking are reused. Gas overrides remain per leg; token-paid gas stays disabled.

The trusted-UI route retains the internal-operation reset barrier. Session
restoration runs once, then every leg and its final broadcast recheck the auth
epoch, expiry-aware unlocked capability, and exact account/device/path binding.
History remains absent while awaiting approval and commits before raw broadcast.
For each non-final call the executor waits up to 60 seconds for a successful
receipt matching the submitted hash before requesting the next signature.
An unresolved prerequisite returns to Activity polling without resuming the
sequence. The last call uses normal asynchronous receipt tracking.
Device rejection, definitive failure, revert, ambiguous broadcast, or bookkeeping
failure after submission stops the remaining calls. Partial submissions return
the submitted history IDs and a visible warning, avoiding an automatic replay.


## Cross-Chain Bridging

The Swap surface doubles as a Bridge surface when `sellChainId !== buyChainId`. There is no separate Bridge entry point — Bankr/private-key/seed/Ledger/Trezor accounts use the same UI, confirmation screen, and wallet-type routing. Safe accounts use this surface only for same-chain proposals until destination Safe deployment verification is available. See `_docs/BRIDGE.md` → "Extension support" for the full breakdown.

### Architecture

```
SwapView (flow-owned sellChainId and buyChainId; selector does not update dapp chain)
  │
  ├─ same chain → existing 0x swap (fetchSwapPrice / Quote)
  │
  └─ different chain → bridge mode
       1. fetchBridgeQuote → walletchan.eth.sh/api/bridge/quote
          (server applies sWCHAN-tiered fee; same isPremiumFee surfaced)
       2. route selection → use manualRoutes[0]; the server adapts Socket V3
          result.routes[] into this legacy field.
       3. handlePrepareBridge → re-quote and use approvalData + txData from
          manualRoutes[0] directly. Socket V3 has no build-tx or submit step.
       4. SwapTxEntry[]: [approve?, bridge] with bridge meta on the last entry
          (requestHash stores Socket's quoteId for status polling)
       5. SwapConfirmation (same screen) renders with bridgeMeta prop —
          title flips, dest chain badge appears, gas plumbing unchanged.
       6. Bankr path: encodeBatchCalls → ERC-7821 atomic via executeSwapBatch.
          PK / Seed path: EIP-7702 atomic via executeSwapAtomicPK when a delegate
          is available; otherwise sequential via executeSwapDirect.
```

### Persisting & polling destination status

| Concern | File |
|---|---|
| Bridge metadata on `CompletedTransaction` | `apps/extension/src/chrome/txHistoryStorage.ts` (optional `bridge?` field) |
| In-flight bridges across SW restarts | `apps/extension/src/chrome/requests/pendingBridgeStorage.ts` (`pendingBridges` chrome.storage.local key) |
| Status polling | Stable `apps/extension/src/chrome/bridgeStatusPoller.ts` facade over `bridge/statusPolling.ts` and `bridge/statusApplication.ts` (5s → 30s exp. backoff, 15-min cap, stored quoteId/requestHash, terminal `BungeeStatusCode` values) |
| Post-source-tx hook | `txReceiptPoller.applyReceiptToHistory` calls `maybeStartBridgePolling(txId)` on success; the Bankr direct-success path in `transactions/swaps/bankrLeg.ts` does the same |
| Service-worker restart resilience | `background/composition/lifecycle.ts` injects `resumePendingBridgePollers()` into `background/lifecycle/startupRecovery.ts` |
| Browser notification | `bridge/statusNotification.ts` maps terminal copy and stores the **destination** explorer URL under `notification-<id>` before using the shared Chrome notification effect |

The bridge poller uses the same in-memory model as `txReceiptPoller` (no `chrome.alarms`). Tradeoff: destination updates only progress while the SW is alive. The resume hook covers SW death — the next popup-open eventually catches the terminal state and fires the notification.

### Compromised account routing

The single and multi-token forms require a separate receiver. Indicative
pricing uses the existing route. Review requests a fresh firm 0x quote
with `recipient` or a manual Socket quote with `receiverAddress`. These
providers learn the source and destination addresses. A worker-only cache
binds the exact transaction, at most one bounded approval per input,
minimum, network, receiver and deadline for up to 90 seconds. Permit2
permissions, alternative order signatures, missing minima, missing manual
bridge calldata and expired pins require a fresh compatible route.

Each source network requires an independent payer review. The transaction
uses the reviewed private relay or public RPC. The worker enforces the sum of same-chain
output minima per token. The destination RPC checks for existing receiver
code on a bridge. The receiver must be present in the pinned calldata,
but this is a consistency check. Socket and the underlying bridge remain
trusted to deliver the quoted output. No source-chain assertion can
verify destination delivery. Refunds may return to the exposed account.
Activity tracks the source hash and the original Socket quote IDs.
