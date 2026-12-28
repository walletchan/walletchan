# RPC, remote images and external services

### Privileged Network and Remote-Image Boundaries

The extension has broad HTTP(S) host access, so background fetches must not
turn that privilege into a private-network proxy or an unbounded memory sink.

`dapp/reputation/` separates local checks from scheduled snapshot downloads.
Only fixed public dataset URLs are fetched, without hostname queries, credentials,
referrers, or redirects. Downloads have 15-second and 8/4 MiB decompressed bounds.
Schema/count/string checks and content-revision validation precede activation;
SHA-256 checks integrity but is not a publisher signature. Upstream freshness
is preserved across revalidation and failures, and older snapshots cannot replace
newer data. The cache is isolated from wallet data in a separate IndexedDB database.
Missing/corrupt cache data falls back to validated packaged lists; missing all
coverage yields the existing non-blocking unavailable warning. Known stale threats
retain acknowledgement requirements. Recognition never grants permission or
signing authority. Updates need no secret access or wallet-data migration.

`network/safeRpcForwarding.ts` applies the following boundary to injected-provider and
WalletConnect RPC forwarding:

- Only the explicit public read/simulation method allowlist is accepted; raw
  transaction submission, signing, debug/admin, and stateful filter lifecycle
  methods are rejected.
- Injected requests must name an exact RPC URL already present in
  service-worker-owned `networksInfo`. Retired built-in entries cannot authorize
  forwarding, even before the next wallet open persists network cleanup.
  WalletConnect resolves the same trusted
  chain configuration before calling the shared forwarding primitive.
- URLs must be HTTP(S), must not contain URL credentials, and are classified
  with `privateNetworkPolicy.ts`. Public sites cannot name literal/reserved
  loopback or private targets. Loopback dapps may reach loopback RPCs; a LAN
  dapp may reach only another port on its exact hostname, not a different
  private host. Literal IPv4, IPv6,
  IPv4-mapped IPv6 (including WHATWG's canonical two-hextet form), localhost,
  link-local, private, carrier-grade NAT, IPv4 documentation/benchmark,
  multicast, and reserved local hostname suffixes are covered by the
  classifier. The only remote-site exception is an exact active private RPC
  carrying the trusted Settings-only impersonated-transaction opt-in; it still
  receives only the read/simulation allowlist above.
- Redirects are rejected. Requests are capped at 524,288 serialized
  characters, responses are streamed under an 8,000,000-byte ceiling, at most
  16 forwarded calls run concurrently, and each call has a 15-second timeout.
  Remote JSON-RPC error text is capped before it reaches the UI.

The default Ethereum route permits dRPC after a PublicNode transport failure,
throttle or unsupported `eth_simulateV1`. Only explicitly scoped wallet balance,
gas and simulation reads qualify. The backup rechecks sync preferences before
dispatch and receives no custom headers. Probes, dapp forwarding, debug traces,
nonces, custom endpoints, private routes and submissions never use this fallback.
The queue is bounded by count and deadline. Identical in-flight wallet reads
share results only for the same endpoint, scope, method, parameters and timeout.

All other configured-RPC paths use `network/rpcClient.ts`. Its direct JSON-RPC
primitive consumes responses under a deadline and byte ceiling, rejects
redirects, omits cookies/referrers, bounds error text, and caps concurrency.
The shared viem transport also uses a private bounded fetch adapter: it pins
the validated endpoint against request-hook retargeting, accepts POST only,
caps serialized requests at 1 MB, streams responses under 8 MB, shares a
24-request concurrency ceiling, and enforces a 15-second default / 60-second
hard-maximum deadline in addition to the redirect and ambient-credential
policy. This covers simulation, balance, name-resolution, delegation, gas,
nonce, receipt, and local-signing clients. New public RPC configuration must
use HTTPS; explicit local/private Settings RPCs may use HTTP. A dapp-proposed
add-chain URL is checked against the trusted sender origin before persistence,
again before confirmation, and before the privileged chain-ID probe.

The diagnostic Shield readiness route uses that same bounded viem transport to
send 14 fixed reads in JSON-RPC batches of at most three requests to a
user-configured active-chain RPC, or WalletChan's immutable known-chain default.
It is not invoked by the normal Shield UI. The
request contains only `eth_chainId`, five fixed-address `eth_getCode` reads,
the fixed Entrypoint EIP-1967 implementation slot, and fixed public pool/
Entrypoint getters. It contains no WalletChan account, phrase, commitment,
label, amount, recipient, or transaction. The RPC can observe the user's IP and
request timing. WalletChan locally compares every response with the immutable
compile-time-selected manifest; a transport/decode mismatch is a generic failure, never a
fallback or success. The response remains in the service worker. Durable
operation preparation independently runs the same deployment verification
before it can persist or queue a deposit.

After the user enters the desired net Shielded ETH amount, the wallet-UI-only
quote route uses the
selected active-chain RPC for public balance and fee reads plus
`eth_estimateGas` against the pinned Entrypoint native `deposit(uint256)` call.
The RPC receives the selected public address, grossed-up candidate amount,
exact calldata,
and a random throwaway public precommitment, and can correlate those with IP
and timing. That precommitment is never returned, stored, or accepted by a
later preparation path. The handler resolves the submitted account ID,
address, and type against storage; Bankr/private-key/seed-phrase/Ledger addresses may
quote and impersonators fail before RPC. The response is exact decimal strings
for balance, minimum, gross deposit, protocol fee, exact Shield credit, gas
reserve, total, net Max, and affordability. Max selects and re-simulates the
exact post-gas gross balance when fee-floor rounding gives one net amount two
adjacent gross values. Internal RPC errors collapse to one
bounded message. There is no secret access, signing, durable operation, or
mutation dependency.

The separate `privacyPrepareShieldReview` route performs no additional RPC
effect beyond obtaining a fresh quote. It requires a live password or fresh
biometric master session before quoting, then rechecks the auth epoch and exact
stored account under the wallet-secret lock. The dedicated privacy key
decrypts the phrase only in the service worker; neither phrase, derived
nullifier/secret, precommitment, nor calldata is returned. The router projects
only the public chain/account/gross/fee/net/Entrypoint tuple and ready status.
The exact-shape wallet-UI request carries the accepted public gross quote; the
background proves that its fee-deducted value equals the entered net amount and
simulates that exact gross value before using it.

`privacyPrepareShield` performs one fresh deployment verification and quote,
then rechecks the master epoch and exact account under the wallet-secret lock.
Its exact-shape request carries the same public gross quote pin, which is
revalidated against the entered net amount and included in the durable
account/amount correlation key. That non-unique key is authenticated summary
metadata, never operation identity. Only the request UUID is idempotent, so an
exact UUID retry resumes its pinned operation while every fresh UUID atomically
reserves a new index even if an equal deposit is still in flight.
The real durable index is distinct from the review-only reserved index. Its
precommitment and exact calldata are encrypted with the dedicated privacy key
before the IndexedDB operation row and next-index counter commit atomically.
Only a bounded public summary returns through the wallet-UI route;
`privacyListShieldOperations` returns at most the newest 20 such summaries.
Neither route imports a signer, opens wallet confirmation, or performs an
onchain mutation.

The same exact trusted-UI list route may return at most 193 decrypted private
portfolio points only after the service worker verifies the cached privacy key
against the current vault record. IndexedDB stores their balance, price, and
USD value encrypted; malformed/tampered snapshots are ignored. When that key
is cold, the route may still aggregate confirmed and ASP-pending amounts from
the bounded public Shield operation summaries it returns in the same response.
It keeps private-ready, recoverable, and spendable balances at zero and releases
no commitment lineage or encrypted portfolio point. Public mode does not
request or combine these values with any public account portfolio.

Private Unshield is owned by the wallet-wide Privacy Pools identity, not the
currently selected public account. The prepare request accepts only request ID,
amount, and recipient; the execute request accepts only the durable operation
ID. Extra account fields fail exact-shape validation. Both stages require the
live dedicated privacy/master capability and revalidate encrypted commitment
lineage, so changing between Bankr, private-key, seed-phrase, Ledger, Trezor, or
impersonator display accounts cannot redirect the withdrawal or select
different notes.
Agent sessions remain blocked. This is distinct from Shield deposits and
public ragequit, which still need an explicit transaction signer and remain
account-pinned through broadcast.

Receiver-paid Unshield is the explicit signer-bound exception. Its exact
wallet-UI request includes the receiving account snapshot and requires that
snapshot to resolve to a Bankr, private-key, seed-phrase, Ledger, or Trezor account
whose address is exactly the recipient. Impersonators fail request validation. The
background proves with that recipient as `processooor`, validates all eight
public signals, simulates the exact encrypted calldata from the same address,
and checks its native gas balance before creating a trusted pending request.
The standard pinned-account signer path repeats account, calldata, roots,
deployment, and master-epoch authorization before its irreversible boundary.
Queue failure releases the commitment claim; rejection and pre-broadcast
failure become recoverable and release it immediately when unlocked or during
startup reconciliation.

`network/boundedHttp.ts` is the secure-default boundary for fixed WalletChan,
Bankr, swap/bridge, portfolio, CoinGecko, labels, clear-signing, and ABI lookup
HTTP calls. It rejects redirects, cookies, and referrers and enforces one
deadline plus a caller-sized streaming byte cap. Signed sponsored-transfer
authorizations and Bankr API keys therefore cannot follow a backend redirect
to another origin.

Rescue requests multichain NFT holdings from WalletChan only when the
NFTs tab opens. WalletChan receives the IP address and exposed account
address and queries Alchemy with Zerion as fallback. The recipient and
payer are never included. Refresh restarts the lookup. Each further page
requires a user action. The renderer accepts up to twenty pages of fifty
items with a 15-second and 256 KiB limit per page. Only bounded cursors
are sent to the fixed API. Cached NFT thumbnails use the shared SafeImage
worker pipeline. The image CDN sees requests for previews, and no original
metadata URLs are fetched. Suggestions never authorize execution.

The separate domain-reputation backend also publishes public, versioned
`/v1/snapshots/phishing` and `/v1/snapshots/directory` downloads. Only shared
public list data and source freshness are exposed; service credentials remain
exclusive to the unchanged legacy hostname-check route. Snapshot requests do
not initiate upstream requests. Directory ingestion uses fixed HTTPS sources,
byte/deadline bounds, no credentials/referrers/redirects, validation before
publication, and independent last-known-good persistence. Current extension
checks use the local snapshots described above; older released clients retain
their unchanged hostname API until updated. See
`apps/domain-reputation/README.md`.

Portfolio egress has a 4 MiB byte ceiling plus a runtime codec that bounds raw
candidate counts, accepted tokens/positions/assets, string and URL lengths,
chain IDs, decimals, balances, and USD values before state or storage release.
The website also caps its public response to 1,000 value-ranked tokens. Omitted
value/count metadata preserves aggregate totals without retaining unbounded
dust-token objects in the extension.

Wallet-broadcast swaps on Ethereum and BNB Chain use the private submission
RPC by default. Custom submission requires the independent `swapUseRpc` flag
and an exact reviewed URL match before broadcast. Settings and dapp URL
replacements clear previous consent. The badge shows Private for the built-in route and Public for a custom RPC.
No public retry follows a private submission failure.

Swap quote and catalog egress is isolated under `chrome/swap/`. `transport.ts` alone performs
fixed-proxy HTTP reads and retains the 2 MiB quote/catalog / 64 KiB price
ceilings plus bounded remote error text. Token catalogs pass a strict
10,000-entry codec before storage or caller release. `rpcClient.ts` alone resolves a
configured chain RPC through the shared bounded transport. ERC-20 and Permit2
read failures return zero as released UI fallback behavior; they cannot sign or
broadcast. `erc20.ts` and `permit2.ts` contain the only approval calldata
builders, with Permit2 amount clamped to `uint160` and expiry fixed to 30 days.
Token metadata/list/logo caches are non-secret, chain-and-address keyed, and
best-effort on write. The root `swapApi.ts` is an export-only facade, enforced
by architecture and behavior tests under `tests/swap/`.

Transaction simulation caps access-list asset candidates and enriched asset
changes at 128 and NFT change enrichment at 64. Approval projection caps
owner/token/spender pairs at 64 and recognized nested decoding at 128 calls
across four levels. It accepts only exact ERC-20/Permit2 event topics from
successful simulated calls, binds the event owner to the reviewed account and
Permit2 events to the canonical emitter, then requires block-pinned pre/final
allowance reads before claiming verification. Without initial runtime logs,
the isolated owner simulator can verify known ERC-20 grants only for a
matching single or atomic sequence with no owner self-call. Every call and
both reads for the pair must succeed. Runtime discovery stays incomplete.
Same-batch consumption, revocation, reduction, expiry and exact outer Safe
reverts remove the row. Missing readbacks or unavailable Safe-envelope proof
can produce only an explicitly unverified warning. This path uses configured bounded RPC transport,
never debug tracing, retry state overrides, signing, submission, or storage.
Residual-approval projection runs later through the trusted wallet-UI route so
the primary asset preview never waits on it. At one pinned block it starts the
ordinary successful-transfer simulation alongside an optional configured-RPC
`debug_traceCall` whose isolated simulator wrapper preserves the reviewed
wallet/Safe as `msg.sender`. The bounded parser accepts only successful
positive `transferFrom(owner, ..., amount)` CALL frames and derives the exact
token and immediate EVM caller. When tracing is unsupported, transiently
unavailable, malformed, or incomplete, successful Approval events and each
successful request call's own target remain bounded fallback candidates.
Incoming, zero-value, NFT-shaped, failed, malformed, and truncated evidence
cannot produce an actionable warning.

One state-overridden simulator call then captures explicit-success allowance
reads for every candidate before the request, executes the exact ordered calls,
and captures every final read. Any reviewed-call failure, read failure, stale
request fingerprint, or zero final allowance suppresses the actionable row.
The trace transport uses the configured RPC directly under the shared URL
policy, a five-second deadline, two-MiB response ceiling, 512-frame/32-depth
parser bounds, per-endpoint single-flight, and short support/transient caches;
failure is silent and never retries in a loop. Detection stores only
short-lived in-memory opaque evidence IDs. Cleanup re-resolves the exact
durable request and fingerprint before constructing canonical
`approve(spender, 0)` calls, so the renderer cannot author token/spender
authority.
Portfolio-price projections cache only the derived price map with per-account
single-flight reads, so a confirmation cannot repeatedly hydrate or scan
complete holdings rows.

Bankr remote authority is isolated under `chrome/bankr/`: `response.ts` is
pure bounded validation, `transport.ts` owns only fixed-origin bounded HTTP,
`signing.ts` locally recovers the exact personal/EIP-712 signer,
`submission.ts` owns the irreversible-start and ambiguous-outcome boundary,
and `jobs.ts` owns bounded polling. `credentialBinding.ts` hashes only
authenticated ciphertext metadata, while `pendingAuthorization.ts` performs
the final pinned account/transport/tag gate. The `chat/` subdomain keeps the
unchanged `chatHistory` repository separate from prompt egress and session
orchestration.

`typedData.ts` converts decimal/hex domain chain IDs to exact positive safe JSON
integers before HTTP without mutating reviewed data. Missing IDs remain absent;
null, malformed, fractional, and unsafe IDs fail locally. For an explicit
EIP-712 domain schema, conversion preserves the exact digest. The existing
recovered-signer and auth/release checks remain mandatory.

Remote navigation metadata is separate from image/network fetch policy.
`externalNavigation.ts` accepts public HTTPS only; Settings-owned custom
explorers may retain explicit loopback HTTP(S) for local development while
dapp proposals cannot. It rejects URL credentials,
private/LAN targets, unsafe schemes, and reserved test/onion suffixes. The
portfolio API normalizes DeFi `siteUrl` values before caching, the row repeats
the check for legacy cache entries, unsafe legacy explorer values are dropped
during chain normalization, stored notification links are revalidated when
clicked, and remotely returned chat URLs become links only after the same
public-HTTPS check. External `_blank` anchors/windows explicitly use
`noopener,noreferrer`.

Extension pages self-host Outfit, JetBrains Mono, and Anton through bundled
`@fontsource` assets. They must not add remote font stylesheets, preconnects,
or CSS imports: those disclose extension-page opens and violate the no-remote-
code/store-review boundary.

The exact `browse.html` launcher may store the non-secret
`walletchan:browseBookmarkReminderDismissed:v1` DOM-localStorage flag. It is a
presentation preference only, contains no origin/account data, and grants no
capability. The bookmark reminder does not require the Chrome bookmarks
permission.

ENS/avatar/token-logo URLs are attacker-controlled display metadata.
The local-gateway ENS banner treats the mounted page the same way: its metadata
scraper forwards only a title and `http(s)` or `data:image/*` favicon URL, its
address field accepts only `.eth`, `.wei`, `.gwei`, or a raw 20-byte contract address,
and hosted-gateway navigation goes through the authorized
`ens-open-on-gateway` service-worker route. The manifest-facing
`ensBanner.ts` is initialization-only; parsing, transport, bookmark/gateway
actions, and closed-shadow rendering remain separate audit modules under
`ensBrowsing/banner/`. The banner does not fetch or evaluate page content.
The browser launcher never assigns raw local-gateway SVG favicon metadata to
the renderer. Chromium's same-extension `/_favicon/` resource at fixed size 64
accepts only bounded, credential-free HTTP(S) page URLs. This reads Chrome's
processed local favicon cache, including ordinary dapps and gateway pages;
it does not fetch those pages or query Google's public favicon service.
The extension origin, exact resource path, query-key count and fixed size are
validated before DOM assignment. Other extension IDs, non-HTTP(S) page schemes
and unsafe inline markup remain rejected. Unsupported browsers use local
placeholders. Existing persisted Google favicon URLs and redirects to those
lookup endpoints are rejected by the shared renderer/background image policy
before any fetch. Primary and fallback images load sequentially, so a valid
primary does not trigger a fallback request. No storage keys or shapes change.
Otherwise WalletChan projects only the captured
asset path onto the known public eth.limo, gwei.domains, or w3eth.io origin,
after which the normal public-HTTPS validation and raster decode/re-encode
boundary still applies.

Friendly local-gateway origin labels are also display-only. The renderer maps
an opaque CID/IPNS hostname back to retained `ensResolveCache` metadata only
when the URL is HTTP and its subdomain suffix and effective port exactly match
the user's normalized `ensBrowsing.gatewayHost` and `gatewayPort`. Hosted URLs,
lookalike suffixes, different ports, and unmatched labels remain unchanged.
Expired navigation records may supply a label, but never a route. The raw
browser-attested origin remains authoritative for permissions, provider
authorization, SIWE validation, transaction history, revocation, and opening a
tab, preventing the friendly label from becoming an origin-spoofing boundary.
The associated favicon follows the same display-only match. Unsafe inline SVG
metadata is skipped; renderer components accept only a previously sanitized
raster, a public HTTPS image that crosses the decode/re-encode cache, or
Chrome's same-extension fixed-size processed favicon URL.

ENS contenthash provenance is likewise display-only. Only trusted wallet UI
can call `getEnsContenthashLastUpdated`; content scripts and web-accessible ENS
pages fail the exhaustive background audience gate. The handler accepts one
bounded `.eth` name, sends GraphQL only to the fixed ENS subgraph endpoint with
credentials omitted, applies an 8-second/128-KiB response boundary, and reads
the returned public block through the bounded Ethereum RPC client. It returns
only a public millisecond timestamp or null, does not read account/session
state, and cannot authorize, delay, or mutate a connection request. Diagnostic
logs include only the bounded ENS name, public block number/timestamp, transport
mode, and sanitized failure stage; they never include the Graph API key,
resolver ID, or contenthash value.

`remoteImagePolicy.ts` and the `avatar/` audit domain behind the stable
`avatarImageCache.ts` facade therefore require public HTTPS on the default TLS
port with no URL credentials, reject reserved/private hosts through the same
IPv4/IPv6 classifier, and reject `.test`, `.invalid`, and `.onion`. Up to three
redirects are followed manually and every target is revalidated; fetches omit
credentials and referrers. Explicit raster MIME types are accepted. A generic
`application/octet-stream` declaration is accepted only when the bounded body
starts with a known JPEG, PNG, GIF, or WebP signature; SVG and other rich
document formats never cross the decoder boundary. The response
is streamed under a 2 MiB download ceiling, decoded to pixels, resized to at
most 128×128, re-encoded to WebP under 512 KiB, and only that inert data URL is
cached/rendered. At most two image fetches run concurrently in FIFO order and
same-URL work is single-flight. The renderer sanitizer separately accepts only
policy-compliant remote URLs or bounded base64 raster data URLs, never SVG data
URLs. Raw remote URLs remain inert in trusted renderers until those
background-reencoded bytes arrive. The reset-aware Chrome cache is the sole
image source: legacy DOM localStorage image/portfolio mirrors are purge-only,
persisted entries are revalidated, commits are locked and best-effort, and
reset/fresh onboarding abort plus epoch-invalidate old-wallet work. A storage
write that crosses the reset epoch removes its stale entry before returning.
NFT tokenURI metadata uses the same public-host/redirect rules, streams JSON
under 256 KiB, bounds inline data and display strings, and rejects SVG/HTML
image markup. Confirmed-history NFT display enrichment reads token metadata
through the same bounded configured-RPC transport at the mined block. Durable
history keeps only contract/token identity; the best-effort display cache never
stores token URI and persists only bounded fields plus approved HTTPS image URLs.

---

## External URL inventory

`apps/extension/src/constants/externalUrls.ts` is the audit entrypoint for
extension-owned fixed service destinations and links, including chain defaults,
Safe configuration, ENS subgraph/history/gateways, Privacy Pools ASP/relayers,
RPC recovery fallbacks, and token image hosts. Consumers retain transport,
redirect, timeout, byte-limit, origin, and response validation policies. The
Safe transaction-service host and MetaMask token-image response pin also use
this registry; centralization does not authorize arbitrary service responses.
Dynamic/custom URLs still require their owning domain's validation. The source
guard in `tests/network/externalUrls.test.ts` prevents scattered fixed URLs.

### Clear signing registry integrity

The dedicated public IndexedDB database stores a complete registry and refresh
times. The extension checks HTTPS responses for size, SHA-256 consistency,
supported schema, freshness relative to local data and deployment bindings.
The checksum detects corruption. A compromised publisher could replace both
data and checksum. Descriptors only affect presentation and never confer
signing authority. Keep raw details and independent simulation available.

### RPC diagnostics and notification metadata

Bounded secureHttpTransport may fall back from failed eth_blockNumber to a
validated eth_getBlockByNumber(latest,false) quantity on the same configured
endpoint. Fixed command/step/policy errors may be shown; raw RPC errors, stack,
credentials, URLs, calldata and signed bytes must never be reflected or logged.
Exact retired built-in RPC defaults may normalize by canonical chain/URL; custom
endpoints/credentials are not rewritten. Neither behavior relaxes identity/code/
nonce/receipt/release gates.

safeBunkerRevertWarningsV1 contains only Bunker account IDs, is rebuilt from
authenticated journals and is written atomically with the pending index/journal.
It carries no authority. Canonical confirmed reverts do not block new requests;
the current signer remains exposed until a verified owner rotation succeeds.
A disclosed successor address without a signature is reusable. Retain all normal
master, account, origin, nonce, simulation and final-release checks.

safeBunkerPendingV1 contains only request ID, account ID and creation time; no
calls, origins, payer, signatures or secrets. It merges with the unsigned inbox
by ID, can be read for badges while locked and never grants authority. Journal
writes atomically project it; authenticated repair rebuilds it idempotently.
Reset clears it. Previews, indexes and public deploymentPending flags remain
presentation metadata, never execution capabilities.

### Account identity request privacy

The background `account-identity` runtime port accepts only the exact trusted
wallet UI/onboarding documents (`isTrustedWalletUiSender`), one validated address
and bounded ENSIP-11 chain ID per subscription. It is not a provider message and
must never be exposed through content-script forwarding. No signing authority or
secret material is involved. Cross-surface jobs share cache/in-flight work by
chain and address; disconnected UI subscriptions cannot start queued requests.
Reverse candidates and cached contact-name hints still require matching forward
records. Failed checks fall through in service order. Ethereum profiles use the
configured mainnet RPC for XNS reverse lookup and verify the exact registry
name against the original address before display. XNS never supplies an ENS
avatar, network selection or payment authorization.
Verified-name progress is transient; only complete results use the
existing six-hour `ensIdentityCache` shape. Identity RPC clients disable both
Multicall auto-aggregation and HTTP JSON-RPC batching. Explicit Multicalls contain
one account only, including namehash and NFT avatar follow-ups. Seed discovery
uses per-address sequential portfolio requests and explicit all-address demand.
This prevents request-level identity bundling, not provider correlation through
IP addresses or timing. `scripts/identity-runtime-qa.ts` captures synthetic RPC
traffic from a built extension in a disposable Chromium profile.

### Pre-account Ethereum RPC selection

The onboarding welcome screen reuses the existing `wallet-ui`-only network
read/mutation routes; no provider/content-script message or secret capability
is added. URL checks use the shared configured-RPC policy: public endpoints
require HTTPS, explicit local/private nodes may use HTTP, and embedded HTTP
credentials are rejected. The bounded validation probe sends only `eth_chainId`
to the entered endpoint after Save is pressed, before any account lookup.
Unavailable or wrong-chain endpoints are not saved and do not trigger provider
fallback. The existing `networksInfo` shape and initialization cleanup policy
preserve the chosen endpoint across setup and upgrades. ENS history reads the
same configured URL. Safe receipt recovery does not escape a custom Ethereum
endpoint when it fails; results remain retryable until that endpoint returns.
