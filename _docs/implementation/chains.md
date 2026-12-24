# Chain registration, resolution and switching

## Supported Chains

The following chains are supported for transaction signing (listed in dropdown order):

| Chain | Chain ID | Default RPC | PK/Seed/Ledger/Impersonator | OP Stack | Bankr API |
| --- | ---: | --- | :---: | :---: | :---: |
| Ethereum | 1 | https://ethereum-rpc.publicnode.com | ✅ | | ✅ |
| Arbitrum | 42161 | https://arb1.arbitrum.io/rpc | ✅ | | ✅ |
| Arc | 5042 | https://rpc.mainnet.arc.io | ✅ | | |
| Avalanche | 43114 | https://api.avax.network/ext/bc/C/rpc | ✅ | | |
| Base | 8453 | https://base.drpc.org | ✅ | ✅ | ✅ |
| Berachain | 80094 | https://rpc.berachain.com | ✅ | | |
| Blast | 81457 | https://rpc.blast.io | ✅ | ✅ | |
| BNB Chain | 56 | https://bsc-dataseed.binance.org | ✅ | | ✅ |
| Elysium | 99901 | https://rpc.elysium.kinetiq.xyz | ✅ | | |
| HyperEVM | 999 | https://rpc.hyperliquid.xyz/evm | ✅ | | |
| Ink | 57073 | https://rpc-gel.inkonchain.com | ✅ | ✅ | |
| Linea | 59144 | https://rpc.linea.build | ✅ | | |
| Mantle | 5000 | https://rpc.mantle.xyz | ✅ | ✅ | |
| MegaETH | 4326 | https://mainnet.megaeth.com/rpc | ✅ | ✅ | |
| Mode | 34443 | https://mainnet.mode.network | ✅ | ✅ | |
| Monad | 143 | https://rpc.monad.xyz | ✅ | | |
| Optimism | 10 | https://mainnet.optimism.io | ✅ | ✅ | |
| Plasma | 9745 | https://rpc.plasma.to | ✅ | | |
| Polygon | 137 | https://polygon.drpc.org | ✅ | | ✅ |
| Robinhood Chain | 4663 | https://rpc.mainnet.chain.robinhood.com | ✅ | | ✅ |
| Scroll | 534352 | https://rpc.scroll.io | ✅ | | |
| Sonic | 146 | https://rpc.soniclabs.com | ✅ | | |
| Tempo | 4217 | https://rpc.presto.tempo.xyz | ✅ | | |
| Unichain | 130 | https://mainnet.unichain.org | ✅ | ✅ | ✅ |
| World Chain | 480 | https://worldchain-mainnet.g.alchemy.com/public | ✅ | ✅ | |
| ZKsync Era | 324 | https://mainnet.era.zksync.io | ✅ | | |

The registry in `src/constants/chainRegistry.ts` supplies built-in networks.
`src/lib/retiredChains.ts` identifies retired IDs. Normalization drops their
old built-in entries before the custom-network merge. The existing locked
`ensureNetworksInfo` write persists the cleanup and replaces a retired
selection with the first visible network. Explicit custom entries survive.
The bridge excludes retired IDs even when the provider still lists them.

Arc mainnet (`5042`) and Arc Testnet (`5042002`) ship hidden. Both use
18-decimal native USDC. Mainnet uses CoinGecko price ID `usd-coin` and
platform `arc`. The [0x Swap API](https://docs.0x.org/docs/introduction/supported-chains)
supports mainnet. Socket lists Arc as a destination and allows sending once
the network is visible. The bundled [Arc logo](https://media.socket.tech/networks/arc.svg)
is shared by both networks. Both networks support [automatic EIP-7702 delegation](../7702.md#default-delegate)
with MetaMask's v1.3.0 DeleGator. Bankr signing remains disabled pending
verification. Gas is payable in native USDC.

Elysium (Kinetiq) mainnet (`99901`) uses HYPE (18 decimals) and ships hidden;
its current public testnet (`99801`) ships hidden with the same logo. Official
network settings and both RPC chain IDs were verified on 2026-12-15:
<https://elysium.kinetiq.xyz/docs/connecting-to-elysium>. This is unrelated to
Vulcan Forged's Elysium (`1339`/`1338`): CoinGecko's exact mainnet platform is
`elysium-kinetiq`, its native price ID is `hyperliquid`, and GeckoTerminal uses
`elysium`. 0x's exact Swap API row enables mainnet swaps; both website allowlists
are synchronized. WalletChan's live bridge catalog advertises sending and
receiving through Relay. Bankr remains disabled without verified API support.
Safe Config has no exact `99901` entry, so no official Transaction Service or
recommended singleton version is available; Safe support remains dynamically
gated. Both RPCs expose 11,185 bytes at the default delegate and return true
for the plain batch probe, but neither ID is in the installed MetaMask v1.3
deployment registry. Automatic EIP-7702 support remains false pending verified
official deployment provenance. Pimlico discovery rejected the local credential
for both IDs; neither fee-token catalog enables Elysium. No new token address
or fee-token policy was added.

The bundled `/chainIcons/elysium.png` comes from the live bridge catalog's
`https://assets.relay.link/icons/99901/light.png`; it is a native 728x728 PNG
used directly by notifications, with a light logo surface in both themes.
Elyscan (`https://elyscan.live`) supplies mainnet explorer links; the testnet
uses Conduit's Blockscout (`https://explorer-elysium-testnet.t.conduit.xyz`).
The operator's integrated explorer returned HTTP 429 during research, so its
compatibility with WalletChan's standard `/tx/` links could not be verified.
Testnet Blockscout returned HTTP 403 to the research client; its page rendering
still needs browser acceptance.

Plasma mainnet (`9745`) supports the default EIP-7702 delegate following
[independent execution checks](../7702.md#independently-verified-deployments).
Avalanche C-Chain and ZKsync Era remain disabled despite matching contract
deployments. EOA capability discovery skips both and HyperEVM (`999`).
World Chain (`480`) supports set-code transactions but lacks the default
delegate, so discovery still checks for an existing delegation. See the
[execution checks](../7702.md#eip-5792-capability-advertisement).
These flags apply only to the exact mainnet IDs.

Robinhood Chain mainnet (`4663`) and its native testnet (`46630`) support
WalletChan's automatic MetaMask v1.3 stateless DeleGator path for private-key
and seed-phrase accounts. MetaMask added both networks to the upstream
deployment map in `smart-accounts-kit` PR #277 on 2026-07-14. The installed
deployment package includes both IDs. Live verification on 2026-07-21 confirmed
both RPCs expose the expected v1.3.0 contract at
`EIP_7702_DEFAULT_DELEGATE` and return `true` for the plain ERC-7821 batch-mode
probe. Mainnet and testnet remain native-fee-only because authenticated Pimlico
discovery returned no fee tokens for either chain.

The broader 2026-07-21 registry audit live-probed every configured mainnet and
native testnet. Seventeen native testnets now opt into the default DeleGator
only because their exact chain IDs appear in MetaMask's v1.3 deployment map
and their configured RPC returned the expected bytecode plus a successful
plain ERC-7821 batch-mode probe. The same audit corrected Polygon's native POL
price ID, added MegaETH's CoinGecko platform ID, restored Unichain's installed
viem chain object, replaced Mode's dead mainnet explorer with its operator's
Blockscout URL, and replaced HyperEVM Testnet's unavailable explorer with the
live Hyperscan testnet explorer. Base Sepolia USDC token-paid gas is enabled
after fresh Pimlico discovery and quote verification; all other fee-token
catalog entries were re-quoted without address drift.

### Runtime Chain Resolution

Built-in chain metadata and user-customized chain state are intentionally split:

- `src/constants/chainRegistry.ts` defines the canonical built-in chains and all derived static maps. `MAINNET_CHAIN_REGISTRY` owns mainnet capabilities and mainnet-to-testnet identity mappings; `TESTNET_CHAIN_REGISTRY` promotes current public testnets into complete built-ins with a verified keyless RPC, explorer, native currency, parent identity, and `hiddenByDefault: true`. Legacy/deprecated testnet IDs stay only in a mainnet's `testnetChainIds` array for icon recognition. Existing custom-added testnets are normalized to the native entry by chain ID while preserving the user's selected RPC and visibility.
- `chrome.storage.sync.networksInfo` stores runtime overrides only: the active `rpcUrl`, optional validated explorer overrides, hidden flags, and user-added custom chains. Ethereum migrates the old exact dRPC default to PublicNode. The optional `rpcOnly: true` setting pins explicit choices, including reselecting dRPC, and disables fallback. Custom URLs never opt into fallback. Saved endpoint history is never a fallback pool. Built-in-chain RPC selection/add/edit/remove actions autosave through the validated `updateNetwork` route, while custom-chain name, chain ID, endpoint, explorer, and currency changes remain staged until Save changes. Changing a custom chain ID re-keys its `networkRpcUrls` history in the service-worker mutation so saved endpoints remain attached to that network. `network/dappNetworkApproval.ts` owns confirmed EIP-3085 writes: a request for an existing hidden chain promotes the approved RPC, preserves prior endpoints, clears the hidden flag, and retains WalletChan's canonical identity/capability metadata under the network lock.
- Edit Network shows the block explorer URL for built-in and custom chains. Built-in explorer edits use a dedicated Save explorer URL action; blank restores the registry default. RPC-only updates preserve explorer overrides. Custom explorer edits remain staged until Save changes.
- `chrome.storage.local.networkRpcUrls` stores the optional Settings-only endpoint history as a decimal-chain-ID keyed record of `{ url, name?, allowImpersonatedTransactions? }` objects. Each list is deduplicated by URL and limited to ten endpoints; names are display-only and bounded to 64 characters. The boolean developer flag is opt-in and belongs to that exact endpoint, not the chain. The repository still decodes the released `string[]` shape, so metadata is upgraded lazily on the next successful save. Keeping this auxiliary data local avoids expanding the quota-constrained synced `networksInfo` item.
- `src/lib/chains.ts` is the required merge layer for runtime code. It normalizes `networksInfo`, keeps built-in chains keyed by their registry name, and exposes helpers like `getVisibleChains`, `getResolvedChainById`, and `getStoredRpcUrl`
- `src/chrome/network/networkRepository.ts` owns the network-configuration repository; shared `chainName` context also has renderer/content-script readers and writers (see Chain State and Switching); `rpcHistoryRepository.ts` owns `networkRpcUrls`; and `networkMutations.ts` owns locked service-worker mutations and composes pure `customNetworkValidation.ts` and `networkPolicy.ts`. Every saved endpoint URL and optional name is validated before persistence. Missing history is the normal legacy shape and Edit Network resolves it as a one-item list containing the active `rpcUrl`, so no eager migration is required. Settings UI and dapp `wallet_addEthereumChain` confirmations call extension-only background messages (`addNetwork`, `updateNetwork`, `setNetworkHidden`, `deleteNetwork`, `confirmAddChain`) instead of writing a full popup snapshot back to storage.
- `src/chrome/network/rpcClient.ts` is the final configured-RPC egress boundary. Direct JSON-RPC calls and every viem HTTP transport are request/streamed-response/timeout/concurrency bounded; the viem adapter also pins the validated URL against request-hook retargeting. All paths reject redirects and omit ambient credentials/referrers. New public RPC writes require HTTPS, while existing synced public-HTTP entries remain readable for upgrade compatibility and local/private Settings RPCs may use HTTP. URL userinfo and non-HTTP(S) schemes fail closed even when malformed legacy sync state reaches a read path.
- Remote dapps cannot propose or proxy a private-network RPC unless the dapp is itself local: loopback dapps may use loopback RPCs, while LAN dapps are restricted to another port on the exact same hostname. Settings remains the explicit escape hatch for user-owned localhost/LAN RPC development and accepts local host-and-port shorthand such as `localhost:8545`, canonicalizing it to HTTP before probing and storage.
- Edit Network exposes `This RPC allows sending txs from impersonated accounts` inside each endpoint's Add/Edit form, and manual Add Network exposes the same developer option under Advanced details. Send and Swap remain visible for impersonator accounts and stage their normal review screens. Without the selected endpoint's opt-in, confirmation stays disabled/reject-only. When enabled, a pinned single transaction or each reviewed sequential built-in-swap leg uses the standard `eth_sendTransaction` object (`from`, optional `to`, `data`, `value`, and reviewed gas fields) without a signature. The same exact selected-endpoint opt-in admits the existing bounded read-only provider proxy methods against that private RPC so dapp gas estimation and other transaction preflight can complete; it does not expand the proxy method allowlist. The fork RPC must already unlock or impersonate that address (for example Anvil auto/manual impersonation or a Tenderly Virtual TestNet admin RPC). The background rechecks the pinned account, active RPC, exact endpoint flag, provider authorization when applicable, and reset/effect lease at the irreversible boundary; endpoint changes are serialized against submission. Signatures, ERC-5792/cross-dapp batches, fee-token gas, EIP-7702/ERC-7715 authority, and normal public-RPC impersonator sends remain blocked.
- Custom explorer navigation is normalized separately from RPC configuration. Dapp proposals require public HTTPS. Settings may additionally retain explicit loopback HTTP(S) for local development; unsafe legacy explorer values are ignored rather than rendered.
- `src/contexts/NetworksContext.tsx` is a read-through mirror: it initializes via `ensureNetworksInfo` and subscribes to `chrome.storage.onChanged` for `networksInfo`, so long-lived sidepanels pick up chains added by other extension flows.
- Registry entries may set `hiddenByDefault: true`. The default is applied only when that built-in chain has no stored `networksInfo` entry, so newly introduced chains do not trigger homepage balance RPC calls until enabled, while an existing user visibility choice remains authoritative. Arc, Blast, Elysium, Mantle, Mode, Scroll, Sonic, and every native testnet currently use this default. Settings → Chains presents separate Active and Hidden tabs; showing a testnet makes it available to local signers, Ledger, impersonator flows, provider switching, and other visible-chain consumers without a custom-chain form.

**Important:** Do not read `CHAIN_REGISTRY` and `networksInfo` separately in components/handlers to rebuild chain lists or look up RPC/explorer/native currency data. That is what caused custom-chain support to drift across screens. New runtime chain logic should go through `src/lib/chains.ts`, and new network mutations should stay inside `src/chrome/network/` and use the shared repository/lock so stale popup snapshots cannot delete chains added by the background.

**Default Network**: Base is set as the default network for new installations.

### Custom Chain UX Rules

- `wallet_addEthereumChain` requests for missing or hidden chains open the same Add Chain form used in Settings, prefilled with the dapp-provided values. Requests for an already-visible chain retain the silent success path.
- The user can edit the proposed chain name, RPC, explorer, and native currency fields before saving
- Chain deduplication is by `chainId`, not by dapp-provided name. Approving an existing hidden chain unhides its canonical entry, makes the approved dapp RPC active, and keeps the prior active/saved RPCs selectable in Settings without replacing built-in metadata.
- Dapp-initiated add-chain confirmation auto-switches the active wallet chain after the save succeeds. Settings-based add-chain does not auto-switch
- If the active chain is hidden or a custom active chain is deleted, the wallet immediately falls back to the first visible chain allowed for the current account type and shows a toast explaining the switch
- Do not allow a hide/delete action to leave the current account type with zero visible chains

### CoinGecko Resolution Service

Native asset price/logo resolution is centralized in the
`src/chrome/portfolio/` audit domain and exposed by
`src/chrome/portfolio/coingecko.ts`.

- All direct CoinGecko traffic goes through the background service worker
- `gasEstimation.ts` asks the service for built-in native token USD prices
- `portfolio/tokenCatalog.ts` sends a single batched background message for custom-chain native assets instead of hitting CoinGecko from the popup
- The service batches CoinGecko `coins/markets` requests across a short buffer window, caches market data in memory + `chrome.storage.local`, and caches search/resolution results for unknown custom assets
- ERC-20 batch price resolution tries GeckoTerminal's batched endpoint first, then falls back to CoinGecko one contract address at a time because CoinGecko's public `/simple/token_price/{platform}` endpoint rejects multi-address requests
- On CoinGecko `429`, the service falls back to cached/stale data and backs off briefly instead of hammering the API
- `coingeckoState.ts` owns the shared native/ERC-20 cache and backoff state;
  `coingeckoNative.ts`, `coingeckoErc20.ts`, and `directTokenPricing.ts` own
  bounded provider effects. The public facade contains no storage or network
  policy.
- Persistent metadata/image cache writes are best-effort. The stable
  `src/chrome/storageCachePruner.ts` facade delegates to
  `storage/cachePolicy.ts` and `storage/cachePruner.ts`, which run on
  service-worker startup and every 6 hours to delete expired non-critical
  entries so cache bloat cannot block vault/account/pending-request writes.
- `portfolioHoldingsCache` is also pruned there; it stores only public Holdings display snapshots for faster popup/sidepanel first paint and is safe to drop at any time.

ERC-20 display metadata is centralized behind the stable
`src/chrome/tokenMetadata.ts` facade and implemented in
`src/chrome/tokens/tokenMetadata.ts`.

- Resolves name/symbol/decimals via `fetchTokenInfo`
- Resolves logos through the swap token list, Bungee token list, watched-asset
  custom tokens, `tokens/tokenLogoConstants.ts`, then the WalletChan API's
  verified deterministic token-icon fallback
- Portfolio catalog calls skip the Bungee token-list fallback so holdings render from the portfolio API/RPC without waiting on bridge token metadata
- Used by receipt asset-change extraction, tx details backfill, clear-signed snapshots, batch call summaries, approve cards, and portfolio auto-add stubs so custom swap/bridge chains do not diverge by page
- Logo image bytes are warmed through the shared `ensAvatarImageCache` sanitizer as soon as a metadata lookup finds a URL. Renderer pages read only the reset-aware `chrome.storage.local` cache through `src/lib/avatarCacheClient.ts`; legacy DOM-localStorage mirrors are purged and never rehydrated.

The remaining released token utilities share the `chrome/tokens/` audit
domain while retaining their root import paths as export-only facades.
`customTokenStorage.ts` alone owns the unchanged `customTokens` array and
`local:customTokens` lock. NFT URI parsing/field/raster policy is pure in
`nftMetadataPolicy.ts`; `nftMetadata.ts` alone owns the public-HTTPS fetch,
manual redirect revalidation, five-second deadline, and 256 KiB body cap.
Unknown calldata scanning remains capped at 64 unique ABI-padded addresses.
Reserved EVM precompile addresses (zero through `0x11`) are excluded from these
guesses: small NFT IDs/quantities must not become gas-exhausting token probes.
One Multicall3 preflight keeps contracts whose `balanceOf(address)` succeeds or
whose ERC-165 response identifies ERC-1155, caches only complete ERC-20
name/symbol/decimals for ten minutes, and deliberately returns the original
bounded candidates when Multicall3 is unavailable.

ERC-1155 simulation outflows are projected from successful TransferSingle/
TransferBatch logs, netted by contract and token ID. `simulation/simulatorCall.ts`
keeps the original bytecode `eth_call` authoritative and replays its exact
bytecode/state overrides through `eth_simulateV1`, with bounded callTracer-log
fallback. Only matching return bytes can supplement the original asset preview;
optional logging failures retain its ERC-20/ERC-721/native results and verdict.
Reverted trace subtrees are excluded. The shared single/batch path supplies
atomic, non-atomic, cross-dapp and Safe/Bunker consumers without signer dispatch
changes. Incoming ERC-1155 post-state metadata is preserved while amounts are
netted, including receipt-then-send cancellation. Both logging APIs unavailable
still means outgoing ERC-1155 cannot be shown on that endpoint. No signing,
authorization, message schema or persisted storage change is involved.

### Per-Account-Type Chain Restrictions

Not all chains are supported by all account types. The Bankr API only supports a subset of built-in chains (currently Ethereum, Arbitrum, Base, BNB Chain, Polygon, Robinhood Chain, and Unichain — see `isBankrSupported: true` in `chainRegistry.ts`). The remaining built-ins are available for PK, Seed Phrase, Ledger, and Impersonator accounts. PK / Seed / Ledger / Impersonator accounts can additionally add arbitrary custom EVM chains via Settings → Chains; Bankr accounts cannot use custom chains. See [hardware signer capabilities](./overview.md#account-type-extension-checklist) for device-specific limits.

**Constants** (derived from `src/constants/chainRegistry.ts`, re-exported via `src/constants/networks.ts`):

| Constant                    | Purpose                                                        |
| --------------------------- | -------------------------------------------------------------- |
| `ALLOWED_CHAIN_IDS`         | All supported chain IDs (superset, used for global validation) |
| `BANKR_SUPPORTED_CHAIN_IDS` | Chain IDs supported by Bankr API accounts only                 |
| `OP_STACK_CHAIN_IDS`        | OP Stack L2 chains (for L1 fee breakdown in gas display)       |

**Enforcement points:**

1. **UI dropdown** (`App.tsx`): Chain dropdown filters by `activeAccount.type` — Bankr accounts only see `BANKR_SUPPORTED_CHAIN_IDS` chains
2. **Account switch** (`App.tsx`): When switching to a Bankr account, if current chain isn't supported, auto-switches to first supported chain
3. **Background validation** (`transactions/bankrConfirmation.ts`): `handleConfirmTransactionAsync` (Bankr path) rejects chains not in `BANKR_SUPPORTED_CHAIN_IDS`
4. **Inpage validation** (`impersonator.ts`): Validates against `ALLOWED_CHAIN_IDS` (imports from constants, no longer hardcoded)

**When adding a new built-in chain:** Add its mainnet entry to `MAINNET_CHAIN_REGISTRY` in `src/constants/chainRegistry.ts`, then add each current public testnet to `NATIVE_TESTNET_SPECS`. All derived maps and runtime resolvers auto-populate. See [ADD_CHAIN.md](../ADD_CHAIN.md) for the full checklist.

**When adding runtime chain behavior:** Extend `src/lib/chains.ts` instead of duplicating another `networksInfo` merge in a component or background handler.

## Chain State and Switching

There is no wallet-wide selected network in the current product UI. Network
selection belongs to the relevant context: an injected dapp tab, a Send/Swap
flow, or WalletConnect. Do not describe the persisted `chainName` field as a
single global network governing all wallet activity.

### Current state ownership

- **Injected provider:** each loaded content script owns
  `bridgeState.chainName` / `bridgeState.chainId`. This is per loaded tab/document,
  not a durable per-origin chain preference. The inpage provider holds the
  corresponding public chain ID.
- **Dapp UI:** the connected-site `HomeDappDock` selects the active tab's network.
  `App.tsx` queries the tab with `getInfo` on activation and sends `setChainId`
  when its chain context changes. This renderer state is not a wallet-wide
  transaction-network authority.
- **Wallet flows:** Send and Swap have their own network selection and request
  pinning. Swap owns `sellChainId` / `buyChainId`; its `onChainChange` prop is
  currently unused. Some launch paths in `App.tsx` still update `chainName`
  while seeding a flow, so do not assume all legacy state coupling is removed.
- **WalletConnect:** `walletConnect/chainState.ts` owns the separate local
  `walletConnectChainId`, shared across WC sessions. If missing/invalid, it
  consults the shared saved `chainName`, then an eligible visible-chain fallback.
- **Shared saved context:** `chrome.storage.sync.chainName` remains a
  compatibility/initialization value. Provider switches and renderer context
  updates still write it. Already-connected pages read it to initialize their own chain; unconnected
  pages always start on Ethereum mainnet. The shared value can still carry
  context between connected pages; live tab state is not durable per-origin
  chain persistence.

### Same-origin embedded dapps

Etherscan's Write Contract panel discovers providers inside a same-origin
iframe. Inpage `sameOriginFrame.ts` reuses the top document's WalletChan provider
through EIP-6963 discovery, exposes that exact object locally, and skips the
child's independent result router. Its bound methods therefore use the top
content-script transport and existing tab chain/account state. Discovery works
whether the top provider is already ready or announces later. Other wallets'
announcements are ignored. Cross-origin/opaque frames cannot access this path,
and all direct background iframe requests remain rejected. This does not add a
cross-frame postMessage forwarding channel or weaken sender authorization.

### Pre-connection privacy and switch approval

`provider/contentBridge/initialization.ts` exposes Ethereum mainnet (`0x1`) to
unconnected sites, independently of saved `chainName`, and keeps account
addresses hidden. `eth_chainId` and `net_version` remain readable and use that
public provider state. Trusted-UI `setChainId` forwarding now checks account
permission for the target chain before publishing an update; unconnected pages
retain mainnet. Revocation resets the public chain to mainnet and invalidates
pending switch continuations. Chain revisions discard stale asynchronous UI
updates that would overwrite a newer switch.

`accountChainRoutes.ts` validates the switch target before opening approval.
Unknown/hidden chains return `4902`; malformed IDs return `-32602`. A known
switch from an unconnected site queues the existing `requestDappConnection`
flow with the requested chain ID and waits for its durable result. This works
also when the target is the public mainnet default. Rejection retains `4001`;
concurrent switch requests return `-32002`. Connection approval uses the normal
exact-origin/top-frame checks and existing request-surface opening path.

After approval the bridge reloads network metadata and account type, checks
Bankr network support, and rechecks connected-origin account visibility.
Imported Safe visibility requires an existing Safe record, not deployment or
approval capability on the requested chain. Transaction/proposal actions retain
their own exact-chain deployment and authority checks. The bridge checks revocation
again after the shared renderer-context write before publishing the switch. A request ID
correlates each switch response, so unrelated add-chain or switch responses
cannot resolve it. No signing or transaction submission is part of this flow.

`wallet_addEthereumChain` retains its existing connected-site requirement and
separate network approval; this change does not add pre-connection add-chain
support. Regression coverage lives in `tests/provider/connectionBoundary.test.ts`
and `tests/provider/inpageRouting.test.ts`.

### Connected dapp switch flow

1. `wallet_switchEthereumChain` sends `i_switchEthereumChain` to the content
   script through `provider/inpage/accountChainRequests.ts`.
2. The content script validates the configured target, connects if necessary,
   then rechecks permission and account support on that target.
3. Success updates that content script's chain and writes shared saved
   `chainName`, then posts `switchEthereumChain` back to the page.
4. The inpage provider resolves the request with `null`, updates its chain ID,
   and emits `chainChanged` only when the value changes.
5. When the chain name changes, the content script requests a background browser
   notification. The background independently checks connected-site authority.

`wallet_addEthereumChain` also requires an existing connection. Existing visible
chains can take the fast path; hidden/new networks use the approval path.
Successful additions switch only when supported for the account type. See
`accountChainRoutes.ts` and `background/chainPromptRouter.ts` for those branches.

For debugging, inspect initialization, page request handling, runtime event
forwarding, and `App.tsx` together. A shared storage key or a variable named
`globalChain` is not evidence of a current global network selector.
