# Portfolio and asset metadata

## Portfolio Bundle

More opens `#portfolio-bundle` behind the full-tab wallet unlock gate.
Creating and editing bundles is unrestricted. Before mounting the overview
or refreshing holdings, the wallet checks for one Legend or higher member.
The worker checks vault balances individually on Base, stopping at the first
qualifying member in the overview. The editor checks all selected candidates
for badges. The RPC still sees request timing and IP. Results are shared in
worker memory for up to one minute. Stakes are never combined. A locked or unverified bundle shows synthetic
data, skips holdings and history, and stays editable. Explore demo data unmounts the rank check and uses local sample holdings,
packaged artwork and synthetic chart history. The demo footer opens the real
account picker or editor for the selected bundle. Returning from staking
rechecks the selected bundle. Only the selected bundle refreshes. Its renderer hydrates matching Home cache
entries in one read, then requests individual addresses serially, waiting two
seconds plus a fresh random 0–500 ms after each response from either provider. HTTP 429 stops
the queue and defers retries for 30 seconds. The cooldown survives bundle
switches within a tab. Successful address responses are reused across tabs for six hours.
Manual reload bypasses the cache. Pending addresses refresh in descending net USD
order from the last complete pass, falling back to cached holdings for older bundles.
Partial passes keep the previous order. Only the latest ranking is stored, independently
of hourly chart points. Account and Safe storage updates recheck
the tier in place, preserving the current queue while access remains valid.
A failed or negative check unmounts the overview and cancels its queue. A visible view refreshes every six hours and retries
failures after five minutes. The age label reflects the oldest member. Switching or leaving cancels
the queue. Bundle responses never displace Home’s RPC-verified snapshots.
Each address contributes public API holdings including signed positions and
omitted token value. No additional RPC discovery runs for custom assets.
Complete refreshes record at most one hourly point. Bundles share the account
retention policy of eight days of detail and daily history through 400 days.
Two points in the recent chart window enable the chart and heatmap. The
heatmap reads the selected bundle’s entire retained series. Changing members resets the series. Renaming preserves it.

The editor selects wallet accounts by address. Previously saved addresses
remain in the bundle after wallet removal until explicitly removed. Owner
rows use local labels, cached ENS profiles and cached avatar images. Missing
accounts fall back to a blockie and shortened address. Token distribution
uses token USD value only, grouping holdings beyond the largest eleven and
omitted value into Other. The first-use preview uses synthetic data.

## Token Holdings & Transfers

### Portfolio API

Token holdings are fetched via a provider-agnostic website API route:

- **Website route**: `apps/website/app/api/portfolio/route.ts` (GET `/api/portfolio?address=0x...`)
- **Extension client**: `portfolio/api.ts` fetches from `https://walletchan.eth.sh/api/portfolio`
- **Response format**: Provider-agnostic `PortfolioResponse` with bounded
  `tokens[]`/`defiPositions[]`, complete `totalValueUsd`, and truncation metadata
  (`tokenCount`, `omittedTokenCount`, `omittedTokenValueUsd`, and per-chain
  omitted value)
- **Provider order**: Zerion primary, Alchemy token-only fallback

Zerion is queried without `filter[chain_ids]` so balances and DeFi positions on
new Zerion-supported EVM chains can appear without changing the WalletChan API.
The provider resolves Zerion string chain IDs to numeric EVM chain IDs using the
Zerion `/v1/chains/` endpoint plus static fallbacks for known slugs; positions
that cannot be represented as a numeric EVM `chainId` are skipped because the
public `PortfolioResponse` contract uses numeric chain IDs.

The Alchemy fallback follows every `data.pageKey` before normalizing balances
and computing totals, keeping the same network selection and cache policy on
all pages (including after a free-tier retry). Repeated cursors, failed later
pages, or more than 200 pages / 20,000 raw entries fail the provider instead of
publishing an incomplete portfolio as complete.

After response bounding, the website fills missing wallet/DeFi asset logos from
chain-and-contract-matched CoinGecko token lists shared with the swap token-list
route. Built-in native assets use absolute hosted native-asset icon URLs (ETH
on Base uses the Ethereum icon). Existing provider logos and explicit overrides
win. Lists are cached for an hour, concurrent reads are deduplicated, stale
lists survive refresh failures, and cold requests time out after five seconds.
Logo lookup failures do not affect balances or totals; summary-only responses
skip logo enrichment. This gives external consumers the same basic token-list
fallback without requiring extension-local metadata resolution.

The website sorts provider wallet tokens by value and returns at most 1,000
tokens, 100 DeFi positions, and 50 assets/rewards per position. The complete
provider total and omitted token value remain in the response, so limiting dust
does not understate the portfolio header or per-chain totals. The extension
independently enforces a 4 MiB transport ceiling, validates/caps strings, URLs,
numbers, addresses, token/position arrays, and rejects more than 20,000 raw
token candidates before any response can enter React state. Legacy uncapped
responses are reduced to the same 1,000-token value-ranked working set; native
assets receive a bounded preservation pass. This resource policy remains
internal; portfolio screens do not describe response truncation to users.

Screens that need only an aggregate use the `summary=1` response projection.
Send and Swap keep at most 200 ranked portfolio assets in React/RPC working
state, while pinning native assets, custom assets, recent receipts, and an
explicitly selected asset. Token-management screens use a 300-asset working
set. Shared token pickers and hidden-token management mount/cache logos for 60
rows at a time and advance with normal pagination. The background indexes up to 10,000
validated swap tokens for Send and supplemental Swap/Bridge search. The
Bungee catalog retains its separate 2,000-entry cap. Both requests retain
2 MiB transport ceilings. Search terms and exclusions stay in the extension.

While public Holdings is mounted (including its Activity tab), a renderer-owned
60-second timer refreshes the portfolio without a skeleton. It uses the latest
account loader, skips ticks during loading or onchain balance refresh, and is
cleared on unmount or account/network changes. There is no background-worker
polling after the portfolio closes. Timed refreshes use the same cache bypass
as manual refreshes.

Explicit Holdings refreshes propagate `forceRefresh` through the token catalog
and request `/api/portfolio?address=…&refresh=1` with browser `cache: no-store`.
The route returns `Cache-Control: no-store` and bypasses the Next.js balance
cache for every active provider (including Zerion pagination and Alchemy
fallback requests). Ordinary reads retain 60-second caching; Zerion chain
metadata keeps its separate cache. This removes wallet-owned cache delays,
but discovering externally received tokens still depends on provider indexing
or a user-added token address for direct RPC verification.

### Onchain Balance Verification

API portfolio data is shown immediately, while onchain balances are verified in the background via `portfolio/onchainBalances.ts`:

- **Multicall3** (`0xcA11bde05977b3631167028862bE2a173976CA11`, same address on all chains) batches native `getEthBalance` and ERC20 `balanceOf` calls into a single multicall per chain. Registry entries with `hasNativeToken: false` are excluded before RPC work; Tempo uses this policy because its `eth_getBalance` response is a compatibility sentinel, not a user-owned asset. Tempo's USD/6 EVM currency metadata remains available to fee and transaction renderers; only balance-bearing/selectable native-token paths are disabled.
- Calls are chunked into batches of 100 to avoid oversized RPC requests
- Execution is capped at four chains concurrently, with an 8s deadline including queueing and any Ethereum fallback.
- Cached viem clients per chainId for performance
- Falls back to API values on any error (per-token or per-batch)
- A failed token read does not by itself label the chain RPC unhealthy. The
  home warning is eligible on transport failure or when all token reads
  and a final health probe fail. Transport failures skip per-token retries.
- `fetchOnchainBalances(..., { preserveZeroBalanceTokens: true })` keeps zero-balance entries within a selector's bounded working projection instead of dropping them after verification

### DeFi debt accounting

Website Zerion normalization routes explicit `loan` and legacy `borrow` position
sides into optional `borrowAssets`. Octav maps its explicit `borrowAssets` too.
Debt legs carry positive quantity/USD magnitudes; each is subtracted once from
supply plus rewards. The actual provider and extension API types share this
additive shape; missing debt collections remain readable as empty. Server and
extension bounds cap each collection to 50 legs, retaining the provider net
position value even when display legs are truncated. Negative net values survive
aggregate/summary responses, chain totals, hiding tokens, cache round-trips, and
new snapshots. Missing WCHAN debt prices reduce net value when enriched.

`PortfolioDefiPositionRow` displays debt in a separate Borrowed / Debt section
with negative USD values and the existing privacy mask. V4 holdings caches reject
old gross-valued caches and reuse the idempotent owning-domain startup/periodic
pruner; wallet secrets, account records, and existing historical snapshots are
unchanged. Historical chart values cannot be retroactively repaired without the
original per-position data. Preview home scenarios `portfolio-debt` and
`portfolio-debt-only` expose collateral/debt and negative-only states. Local live
testing needs `pnpm dev:website` plus `pnpm dev:extension` so the extension calls
the locally fixed provider rather than the production backend.

### Shared Portfolio Token Catalog

`portfolio/tokenCatalog.ts` is the single source of truth for wallet token lists shown across the extension. It builds a shared catalog consumed by `TokenHoldings`, `TokenTransfer`, and `SwapView` by merging:

- Portfolio API tokens
- User-added custom ERC-20 tokens from `chrome.storage.local.customTokens`
- Recently received ERC-20 stubs from `chrome.storage.local.recentlyReceivedTokens`
- Native token placeholders for visible chains whose registry policy permits a real native token
- On upgrade, a v3.19 user-added Tempo record is canonicalized into the built-in `Tempo` entry by chain ID. Its RPC override and hidden/visible preference survive, while stale custom explorer/native-currency metadata is replaced by the registry policy. If the user renamed the custom record, its active-chain selection is migrated to the canonical `Tempo` name in the same locked storage update. The generated add-network catalog excludes Tempo mainnet so it cannot reintroduce the released ETH/18 metadata.
- CoinGecko USD price fallback for custom-chain native tokens when the portfolio API has no price (for example `MON` on Monad)
- ERC-20 metadata fallback via `tokenMetadata.ts` so recently received/custom tokens can reuse the same logo/name source as Swap/Bridge selectors
- The CoinGecko fallback runs through the background `portfolio/coingecko.ts` facade, which shares rate-limit/cache state across focused native and ERC-20 services and persists market/search caches in `chrome.storage.local` so reopening the popup doesn't cold-start CoinGecko traffic each time
- `TokenHoldings` first calls the catalog with enrichment disabled so Portfolio
  API data and the complete provider total render immediately. Expensive work is
  progressive and bounded to 24 rows: the initial page prioritizes explicitly
  refreshed/recent assets and native assets, while later pages run live balance
  verification, missing metadata/native-price enrichment, and safe image-cache
  requests only as the list approaches them during scrolling. Page enrichment
  operates on the existing catalog slice and never refetches the complete
  portfolio response. Holdings deliberately skips ERC-20 price fallback during
  enrichment to avoid fan-out/rate limits from token-price APIs; it keeps
  Portfolio API prices until the portfolio backend indexes newer values.
  The narrow exception is a positive Base WCHAN holding with a zero API price:
  `portfolio/wchanPrice.ts` uses the staking screen's `fetchTokenPrice` lookup
  before catalog totals are calculated, including when enrichment is disabled.
  Exact chain/address matching prevents symbol lookalikes from inheriting the
  price; positive API prices are preserved and lookup failures leave rows intact.
  The same lookup also prices positive, zero-valued Base WCHAN assets and rewards
  inside DeFi positions (including Uniswap liquidity), even without a wallet
  WCHAN balance. Only the missing leg values are added to each provider position
  total; existing asset values are preserved. Holdings and positions share one
  lookup per catalog load, and the corrected positions feed portfolio/network
  totals and snapshots.
- Fresh popup/sidepanel mounts hydrate asynchronously from the reset-aware
  `chrome.storage.local.portfolioHoldingsCache` before the live fetch starts.
  The fast catalog paint applies hydrated RPC balances before filtering empty
  rows. Custom-chain native and custom ERC-20 zero placeholders therefore keep
  their cached holdings during revalidation, including failed RPC reads; a
  successful zero read still removes the holding. Browser regression coverage:
  `tests/portfolio/portfolioCachedRpcRefresh.test.ts`.
  Cache V4 is keyed by address plus the visible-chain reload key, capped to four
  entries, limited to 4 MiB total and 1,000 tokens per entry, TTL-pruned after
  24 hours, and treated as optional display data. V3 invalidates older unbounded
  snapshots. The renderer mirror uses the same four-entry LRU boundary. Older
  `walletchan:portfolioHoldingsCache:v1` DOM-localStorage mirrors are purged and
  never read, preventing a replacement wallet from inheriting prior
  addresses/balances/token imagery. Missing/invalid entries fall back to the
  normal live portfolio load.
- Account/network reloads abort the previous portfolio HTTP request. Aborted
  provider work is not converted into the native-only API fallback and cannot
  publish stale state after account selection changes.
- Portfolio balance RPC clients recheck current network visibility before use,
  including cached clients, queued chain work, fallbacks, and health probes.
  Hidden networks are skipped; already-dispatched requests may finish. The home
  alert removes hidden/deleted chains immediately and ignores their late reports.
  Explicit chain-bound operations retain their existing RPC access.
- Cached RPC issue IDs are display metadata only and are not replayed into the
  home warning. Live issue reports wait three seconds before rendering, so a
  normal cache-to-live refresh or short-lived RPC failure clears without a
  distracting banner flash. Repeated identical reports preserve both the
  original reveal deadline and an in-renderer dismissal.

After the merged catalog is built, `portfolio/tokenCatalog.ts` filters global hidden tokens from `chrome.storage.local.hiddenPortfolioTokens` before calculating `totalValueUsd`. This keeps Holdings, Send, Swap holdings, current totals, and newly-written balance snapshots aligned across every wallet address. Recently received token keys are returned alongside the catalog so Holdings can still RPC-refresh those tokens immediately even if their current USD value would normally place them in the collapsed low-value group. `AddTokenModal` removes a matching hidden entry before adding a token; if the Portfolio API already returned that token, no custom token record is created.

Send, Swap, Hide Tokens, ERC-7715 asset lookup, and snapshot refresh request the
catalog without whole-list enrichment. Send and Swap fill missing unit prices
from Home's in-memory snapshot for the same address and network configuration
when it is under 60 seconds old. Match by chain and contract before ranking
the picker rows. Use the current balance for USD value, including verified
zeros. Exact selected-token balance/price
fallbacks remain available, while broad metadata, pricing, and onchain balance
fan-out is reserved for Holdings' visible-page refresh.

Users can hide tokens from the Holdings row overflow menu or from More → Hide Tokens. The More screen reuses the shared portfolio catalog and onchain balance verification, lets users select multiple visible ERC-20 tokens, and writes them to the global hidden-token list in one batch. Its Currently Hidden sub-screen lists hidden tokens across all accounts and can show a token again globally. Bulk hide/show paths force-record a visibility-adjusted current snapshot without deleting existing chart history, then refresh the Holdings tab/chart.

This prevents the send/swap/holdings views from drifting when custom tokens, custom chains, or hidden-token preferences are added.

### Shared Chain Icon Resolution

`lib/chainIcons.ts` is the single source of truth for chain icon rendering across the extension. `ChainIcon.tsx` consumes it everywhere instead of screens reading `config.icon` directly.

Resolution order:

- Built-in registry icon from `CHAIN_REGISTRY`
- Static alias map for common user-added chains and testnets (for example Base Sepolia reuses the Base icon)
- Testnet overlay label on top of the base icon (`SEP`, `FUJI`, `T`)
- Deterministic initials fallback with stable Bauhaus colors for unknown custom chains

Important constraints:

- No chain icons are stored in `chrome.storage`; icon rendering is fully derived from chain ID + chain name
- Known testnets should reuse the mainnet icon with an overlay instead of adding a separate storage concept
- Chain logos that need a contrast surface declare optional theme-aware `logoStyle` metadata on their `CHAIN_REGISTRY` entry. Each light/dark scheme owns its `surface`, `border`, and `insetOutline`; dark themes fall back to the light scheme when no dark override exists. `resolveChainIconMeta` carries the complete treatment to every registered testnet parent mapping, and `ChainIcon` applies the active scheme without requiring a caller-specific chip flag.
- Any new UI that needs a chain icon should render `ChainIcon`, not `config.icon` directly

### TokenHoldings Component

- Shows token list with symbol, balance, USD value, chain badge
- The portfolio network filter starts linked to the active connected dapp's chain. Portfolio options → Auto filter chain disables or re-enables that behavior for both Assets and Activity; disabling immediately shows all networks, while enabling immediately applies the current dapp chain. The default-on preference is persisted in `chrome.storage.sync.followDappNetwork`. While enabled, a manual chain or "All networks" selection detaches the link until a later chain switch requested by that dapp or from the connected-site bottom dock explicitly relinks it. The background emits the verified internal `portfolioDappChainChanged` event after authorizing a provider switch notification; tab IDs prevent a switch in another tab from relinking the active tab's filter.
- Hover actions include Swap, Send, custom-token Edit, and an overflow menu for hiding ERC-20 tokens
- Hiding a token stores a global hidden-token entry, removes it from totals, clears cached holdings, and force-appends a current aggregate snapshot so future chart points reflect the hidden-token view without deleting existing chart history
- Total portfolio value header with hide/show toggle (persisted in `chrome.storage.sync.hidePortfolioValue`)
- Canonical ETH, USDC, and USDT balances are unified across networks by
  default. The checkmarked Portfolio options → Unify Balances row toggles the
  grouped presentation and dismisses the sheet so the result is immediately
  visible; disabling it renders every chain/token entry separately. The
  preference is persisted in `chrome.storage.sync.unifyPortfolioBalances`, and
  missing or malformed values resolve to `true` for released installs.
- 60-second client-side cache plus a best-effort local `portfolioHoldingsCache` for first paint after popup/sidepanel reopen
- Large asset/position collections mount in 24-row pages. An
  `IntersectionObserver` rooted at the WalletChan screen scroll owner advances
  the page with a 240px look-ahead; its visible load-more control remains a
  keyboard-accessible fallback. Search, chain, account, tab, balance-unification,
  and low-value disclosure changes reset the page boundary. Only rendered token
  rows participate in RPC verification and remote-logo raster caching.
  Scroll-driven cache persistence is coalesced for 750ms and chart snapshot
  recording for one second so rapid page advances do not serialize the complete
  catalog or touch extension storage once per page.
- Collapsed low-value rows are excluded from routine RPC verification.
  Expanding them verifies only the rendered 24-row page. Receipt-derived token
  keys remain the narrow exception and are prioritized after confirmation so a
  newly received token updates even while its low-value group is collapsed. A
  failed visible-token RPC read is attempted once per refresh cycle; it remains
  eligible for the next manual, full, or receipt-driven refresh instead of
  immediately rescheduling itself and continuously replacing portfolio state.
- Public chart hover/NumberFlow state is isolated in
  `Portfolio/PortfolioBalanceChart.tsx`, so pointer movement cannot rerender
  Holdings or Activity. A same-address snapshot refresh retains the existing
  chart, and a deduplicated hourly snapshot write does not trigger a chart read.
  The first unresolved load for a new address remains the only public-chart
  skeleton path.
- Refresh icon beside the portfolio privacy control, loading skeletons, empty state
- Click token → opens TokenTransfer view

### Portfolio Snapshot Storage

`portfolio/snapshotStorage.ts` silently records `totalValueUsd` snapshots per address over time in `chrome.storage.local` under the key `portfolioSnapshotsV2`. The legacy `portfolioSnapshots` key is removed on read/write because its aggregate-only records cannot be repaired after the Tempo native-balance sentinel bug. Forced visibility refreshes use the catalog's complete aggregate directly and do not re-query every token balance before `snapshotStorage`.

**How it works:**

- `recordSnapshot(address, totalValueUsd, options?)` is called from `TokenHoldings.tsx` after each portfolio load (preferring onchain enhanced value, falling back to API-only)
- Hidden-token visibility changes call `recordSnapshot(..., { force: true })` to append the current visible total immediately while preserving prior chart history
- Snapshots are deduplicated by default: skipped if the last snapshot for the address is <1 hour old unless `force` is set
- On each address write keep eight days of detail for Home and the last point per older UTC day (also the first after gaps) through 400 days. The heatmap sums observed daily balance changes (including transfers), using the preceding day’s close or the same day’s first point after gaps. Missing comparisons stay blank. No backfill or key migration.
- With values hidden, the heatmap keeps the same colors and shows percentages only, including hover details and accessible labels. Each period uses its tracked change divided by the first comparable opening balance. Nonpositive openings have no percentage. The account identity remains visible.
- Addresses are normalized to lowercase

**Storage shape:**

```typescript
// chrome.storage.local key: "portfolioSnapshotsV2"
{ [address: string]: { timestamp: number; totalValueUsd: number }[] }
```

**Exports:**

- `recordSnapshot(address, totalValueUsd, options?)` — append snapshot (with dedup + prune, or forced append)
- `getSnapshots(address)` — read all snapshots for an address

**Future expansion:**

- **7-day holdings chart**: Use `getSnapshots()` to render a sparkline or area chart on the portfolio view showing value over the past week
- **Per-token snapshots**: Extend the snapshot shape to include per-token breakdowns (`{ symbol, valueUsd }[]`) for individual token performance charts
- **Snapshot on background alarm**: Register a `chrome.alarms` periodic task (e.g., every 4 hours) that fetches portfolio in the background service worker and records a snapshot, so data is captured even when the popup isn't opened
- **Export/analytics**: Expose snapshot data for CSV export or aggregate statistics (daily high/low, % change)
