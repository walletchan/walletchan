# Decentralized browsing

## dapp3 ENS Browser

WalletChan includes the dapp3 ENS browsing resolver inside the extension. The
More screen exposes `dapp3 Browser`, which opens the standalone extension page
`browse.html` in a browser tab. That page is a WalletChan-branded search-bar
launcher accepting a normal `https://` URL, `.eth` name, `.gwei` name, or raw
`0x` contract address, with optional path/query/hash suffixes. It is
intentionally not rendered inside the popup. Ordinary HTTPS URLs navigate
directly; credentials, HTTP URLs, malformed URLs, and inputs over 2,048
characters fail closed.

The launcher intentionally reuses the same resolver path as address-bar
browsing:

1. `pages/Dapp3Browser.tsx` parses input using the dapp3 launcher rules:
   - `name.eth[/path]` -> `http://name.eth[/path]`
   - `name.gwei[/path]` -> `http://name.gwei[/path]`
   - `0x<address>[/path]` -> `https://0x<address>.w3eth.io[/path]`
   - pasted `*.eth.limo`, `*.eth.link`, `*.gwei.domains`, `*.w3eth.io`, and
     `0x<address>.1.w3link.io` gateway URLs are normalized back to the
     underlying ENS/GNS/address target.
   - other valid `https://` URLs navigate directly without entering the
     resolver/interstitial path.
2. Resolver-backed inputs navigate the current browser tab to
   `interstitial.html#<target-url>`.
3. `EnsInterstitial` parses the fragment and sends `ens-cache-check` followed
   by `ens-resolve` to the service worker.
4. `ensBrowsing/resolver.ts` is the stable resolver facade.
   `resolverSupport.ts` owns the bounded direct RPC client and Ethereum mainnet
   Universal Resolver `resolveWithGateways` call. `nameResolvers.ts` resolves
   ENS `contenthash` records so CCIP-Read / ENSv2-backed names such as
   `.base.eth` can expose IPFS/IPNS content. If no supported contenthash is
   present, it falls back to viem `getEnsAddress` (same Universal Resolver
   path), while `erc4804Resolver.ts` probes, fetches, pins, and caches ERC-4804
   / ERC-5219 onchain HTML via the resolved address. `.gwei` names resolve
   through the GNS NameNFT resolver contract on Ethereum mainnet by reading
   `contenthash(namehash(name.gwei))` directly; `.gwei` supports IPFS/IPNS
   contenthashes first, then an explicit `contentcontract` text record.
   `gweiContract.ts` accepts bare/mainnet (`eth:`) and Sepolia (`sep:`)
   addresses; it never falls back to the name owner or payment address.
   Hosted navigation retains `name.gwei.domains`. With local HTML pinning
   enabled, the configured RPC for the content chain reads root HTML using
   ERC-5219 `request([],[])` or manual raw `/` calldata. Local snapshots reject
   non-200, encoded, chunked, non-HTML, empty, and over-1-MiB responses.
   Full path-dependent sites remain available through the hosted gateway.
5. Chromium opens contract HTML in the private `viewer.html` page by default.
   IPFS/IPNS keep their gateway selection. When both local gateway and pinning
   are enabled, contract HTML prefers Kubo. An offline gateway or unreachable
   pin API falls back to the Chromium viewer without changing settings or
   opening a hosted gateway. CORS errors retain the setup flow. The gateway
   probe runs before reusing cached CIDs. Raw addresses and ENS address
   fallbacks probe ERC-4804, GNS uses its explicit content chain, and WNS reads
   `html()`. The viewer offers a user-initiated hosted gateway option.
   `directViewer.ts` consumes one short-lived tab/name handoff or re-resolves
   from the exact viewer URL. HTML never enters the durable resolution cache.
   Only a packaged opaque sandbox renders it. `src/viewer.ts` transfers a
   MessagePort, the bundled provider and the public initial account projection.
   It sends allowlisted calls through the existing content bridge and listens
   for permission, account and network changes. Approval IDs include Chrome's
   document ID so replacing a page invalidates outstanding requests.
   Local Kubo API calls use a 10-second abort and a 64 KiB streaming response
   cap, so a non-Kubo or malicious localhost service cannot pin the service
   worker indefinitely or feed an unbounded control response.
   Navigations to w3link's mainnet pattern (`0x<address>.1.w3link.io`) are
   also redirected to the interstitial and normalized into this raw-address
   path when ENS browsing is enabled.
6. Local Kubo pages load `static/js/ens-banner.js`. Its source entrypoint,
   `chrome/ensBanner.ts`, only initializes `ensBrowsing/banner/controller.ts`.
   The direct viewer mounts the same banner in the parent document using
   its validated name and logical path, without gateway metadata capture.
   Both surfaces apply wallet theme tokens and react to theme changes.
   The banner's restricted input grammar and page metadata live in
   `pageState.ts`; exact runtime requests in `transport.ts`; bookmark and
   hosted-gateway behavior in dedicated action modules; and closed-shadow DOM,
   styling, and SPA synchronization in view/controller modules. The content
   script still performs no name resolution, remote fetch, DNR mutation, or
   script evaluation. Hosted gateway navigation continues through
   `ens-open-on-gateway` so the authorized service-worker path installs the
   per-tab bypass before navigation.

WNS browsing additionally accepts bare `.wei` names and exact
`*.wei.limo` / `*.wei.domains` URLs, preserving path, query, and fragment.
`weiResolver.ts` reads `contenthash(bytes32)` from the existing mainnet WNS
registry (`WEI_CONTRACT`). IPFS/IPNS records use the normal gateway path; an
empty record falls back to the registry's `addr(bytes32)` and the resolved
contract's `html()` function. Invalid/unsupported contenthashes and failed
registry reads fail closed. HTML reads use the bounded configured RPC and
require nonempty output of at most 1 MiB. With both local-gateway and HTML
pinning enabled, the existing onchain HTML cache/pinning boundary stores it
under an isolated Kubo CID origin. Direct mode uses the sandbox, with wei.limo
available on explicit request.
Production Chromium background builds explicitly compact formatting with
Terser because Vite skips its minifier for ES library output. Compression and
name mangling remain disabled; function/class names and license comments are
retained. Development output remains readable, and the existing privacy
worker-boundary scan and 4.25 MiB background budget still run after formatting.
Gateway DNR construction is shared across families while retaining existing
rule IDs, priorities, patterns, and tab-scoped bypass behavior.
WNS gateway interception is enabled only for local-gateway routing and goes
directly to the interstitial. Hosted fallback installs a matching per-tab
ALLOW rule, also removed on tab close. WNS names retain their own namespace
in bookmarks, favicons, and banner gateway actions and never use ENS history.

Hosted-gateway redirect rules are deliberately conditional. The base `.eth` /
`.gwei` and w3link rules are installed whenever ENS browsing is enabled. The
`*.eth.limo` / `*.eth.link` and `*.gwei.domains` rewrites are installed only
when `useLocalGateway` is ON, because WalletChan's hosted fallback already
targets eth.limo or gwei.domains and rewriting that target back to `.eth` /
`.gwei` creates an interstitial reload loop. Before the resolver, cache
fast-path, or content-refresh flow intentionally navigates a tab to eth.limo,
gwei.domains, or w3eth.io, the service worker installs the matching per-tab DNR
ALLOW bypass. That bypass protects tabs from WalletChan's old Dapp3-style
gateway rewrite state after WalletChan has chosen a hosted gateway.

The launcher lists user-pinned `ensBookmarks` entries as "Favorite dapps"
first, ordinary injected sites from `dappPermissions` as "Connected dapps"
second, then the freshest valid `ensResolveCache` entries as "Recently cached
dapps". Favorite cards expose a drag grip that supports mouse, touch, and
keyboard grid reordering. The resulting zero-based `sortOrder` is stored on the
existing non-secret bookmark records; legacy entries remain newest-first and a
new unranked favorite appears before an established custom order. The existing
`ensBookmarks` storage listener keeps open launcher tabs synchronized. The
resolver input also filters connected sites by hostname, title, or
origin while the user types. Connected results use a three-row scroll region so
larger permission sets do not push the rest of the launcher out of view.
`browse.html` obtains the permission list only through the narrow
`ens-list-connected-dapps` route: `ensBrowsing/senderAuthorization.ts` requires
the exact top-level launcher, and `connectedDapps.ts` returns at most 24
origin-derived hostnames with bounded title, sanitized favicon, and last-used
time. It never returns account addresses or arbitrary permission fields.
Connected-site tiles open canonical HTTPS origins in a new active tab through
the same exact-launcher route used by directory results; legacy HTTP origins
retain same-page navigation. Their
hover/focus actions can create a non-secret favorite or disconnect the exact
origin through `ens-revoke-connected-dapp`. That mutation is also restricted to
the exact top-level launcher and delegates to the same complete revocation
lifecycle as Settings → Connected dapps, including pending-request cancellation,
tab account cleanup, page notification, and permission-change broadcast.
Favoriting adds a normalized HTTP(S) `launchUrl` to the existing bookmark
record; permission revocation never deletes that bookmark, so it remains until
the user explicitly removes it from Favorite dapps.
ENS/GNS/onchain tile clicks still submit the name/address back through the same
interstitial path rather than constructing gateway URLs in the page. Gateway
visits can attach optional title/favicon metadata to the cache. Favorite cards
replace the generic saved-state caption with the normalized hostname or
resolver name/path. Local IPFS/IPNS favicon paths are remapped onto the matching
public eth.limo, gwei.domains, or w3eth.io gateway before crossing the raster
cache. When Chrome has already rendered the exact local gateway page's favicon,
the banner stores Chrome's `/_favicon/` projection for that page instead. The
launcher accepts the same processed projection for exact `*.eth.limo`,
`*.eth.link`, `*.gwei.domains`, and `*.w3eth.io` hosted gateway pages. This
allows inline SVG favicons to appear without assigning SVG metadata to the
extension DOM. Missing icons fall back to the hosted gateway `/favicon.ico` and
then a letter tile. Raw `0x` ERC-4804 address-mode resolutions are cached here too so
onchain HTML dapps opened without ENS still appear in the recent tiles.

The same input also performs a 250 ms debounced directory lookup using the
DefiLlama endpoint already used by the website OS page. Only the exact
top-level `browse.html` page can send `ens-search-dapp-directory`. The service
worker normalizes the query to 120 characters, posts it to the exact
`https://search-core.defillama.com/multi-search` endpoint with a 5-second
deadline and 64 KiB response cap, and returns no more than eight bounded
name/HTTPS-route/sanitized-logo records. The key is the public DefiLlama search
client key: the background build accepts `VITE_DEFILLAMA_SEARCH_KEY` or
`NEXT_PUBLIC_DEFILLAMA_SEARCH_KEY` and otherwise reuses the website OS
`NEXT_PUBLIC_DEFILLAMA_SEARCH_KEY`; it is not delivered to the browser-page
renderer. Arrow keys cycle suggestions, Escape dismisses them, and Enter opens
the active result (or the first directory match for free-text searches).
Suggestion activation sends `ens-open-dapp-url`; the exact top-level launcher
is retained while the bounded credential-free HTTPS result opens in a new
active tab. Each suggestion exposes an independent hover/focus star action.
That action stores or removes an origin-normalized ordinary-dapp bookmark and
does not open the suggestion; the existing bookmark storage listener promotes
it into Favorite dapps immediately.
Suggestion and tile logos then use `ens-cache-browser-image`, an exact
top-level-`browse.html` route into the shared avatar raster cache. The page
shows only the decoded/re-encoded data URL written by that cache and never
assigns the DefiLlama or favicon URL directly to an image element.

Bookmark/cache storage listeners plus connected-permission runtime, storage,
focus, and visibility reconciliation keep an open launcher current without a
manual reload.

The launcher keeps a bookmark-page reminder fixed to the viewport's upper-right
corner and shows the platform-native bookmark shortcut. Dismissing it writes
only the non-secret
`walletchan:browseBookmarkReminderDismissed:v1` DOM-localStorage flag; it does
not request Chrome's broad bookmarks permission or invoke a privileged route.

Renderer dapp identity uses the shared display-only
`lib/dappOriginDisplay.ts` projection and `useDappOriginDisplay.ts` storage
adapter. When an exact HTTP origin matches the user's configured Kubo
subdomain gateway host **and port**, the projection matches its IPFS/IPNS label
against retained `ensResolveCache` metadata and displays the original `.eth`,
`.gwei`, or raw `0x` ERC-4804 identity. The storage adapter keeps browser
cards, connection and signing prompts, pending requests, delegated permissions,
activity, and transaction details synchronized after cache or gateway-setting
changes. Resolver records older than the one-hour navigation TTL may be used
for this label only; they are never restored to the navigation cache path.
Exact `*.eth.limo` and `*.eth.link` hosts are also projected back to their
underlying `.eth` identity. That hosted match, or a cached local IPFS/IPNS
match, is the sole renderer eligibility signal for the connection prompt's
contenthash-history lookup; ordinary sites, lookalike suffixes, `.gwei`, and
ERC-4804 address-mode pages do not trigger it.
The same projection supplies favicon sources across those surfaces: a safe
cached raster or processed Chrome favicon first, a local asset path projected
onto the matching public eth.limo/gwei.domains/w3eth.io gateway next, Chrome's
fixed-size `/_favicon/` endpoint for the exact page as fallback, and then the
existing letter tile. Ordinary HTTP(S) sites use that browser-cache projection
too. No public favicon lookup service is used. Inline SVG page favicons remain
excluded from renderer image sources. `DappSiteIcon`, `RequestIdentity`, batch
call identities, pending requests, activity, and watch-asset prompts all
consume this shared order rather than resolving local dapp icons independently.
The underlying origin remains unchanged everywhere authorization, SIWE checks,
permission revocation, history persistence, or tab navigation depends on it.

On local-gateway pages, the injected WalletChan · Browser banner links its left
logo/title cluster to `browse.html` in the same tab. The right side includes a
star button that writes/removes a local `ensBookmarks` entry for the current
ENS/GNS/address identity and path. Bookmarks store only non-secret display
metadata such as title and favicon; connected-site favorites may additionally
store their normalized HTTP(S) origin.

No wallet credentials are used by this flow. It reads the bounded public
display projection of exact-origin dapp grants, reads Ethereum mainnet via the
configured RPC, and optionally writes non-secret ENS / ERC-4804 caches and
bookmarks.
