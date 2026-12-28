# Names and avatars

## Account identity resolution

Account surfaces resolve names and avatars on demand. Results, including misses, are cached in `chrome.storage.local` for 6 hours.

### Network-qualified resolution

`ensUtils.ts` owns ENSIP-11 coin-type selection: Ethereum uses 60, other
supported EVM chain IDs use `0x80000000 + chainId`, and chain 0 explicitly
selects ENS's default EVM record. Resolution always starts on Ethereum L1.
The resolver supplies ENSIP-19 default-address behavior; WalletChan never
substitutes the Ethereum record when a network record is missing or fails.
Chain IDs outside the 31-bit ENSIP-11 range fail closed instead of wrapping.

Send passes its selected chain into `useAddressResolver` and clears old results
on input/network changes, including already-running asynchronous lookups.
Transaction, batch, signature, Safe, approval, typed-data, Shield, and staking
identity surfaces use their pinned network for unknown external addresses.
The shared `useEnsIdentities` hook partitions known wallet accounts and saved
contacts into Ethereum-mainnet profile lookups, preserving the same name/avatar
as the account selector even in Send, recipient pills, and Signing with.
Account and contact selectors request this profile directly. Membership updates
refresh that partition without changing forward resolution or transaction bytes.
Network-independent account lists,
onboarding, and the address book retain Ethereum mainnet profile resolution
when no network is supplied, preserving existing primary names. Explicit chain 0
still selects the new default EVM record; it is not the default API argument.
Account profiles never supply a fallback for an explicitly network-bound lookup.
Every reverse name and contact name hint must forward-resolve to the same address in that scope before display.
The shared address pill requires an explicit chain ID from its caller.

The existing `ensIdentityCache` storage key now holds entries keyed by
`chainId:lowercaseAddress`. Legacy address-only entries are not reused. Expired
complete entries remain visible while refreshing; unverified name hints remain hidden until forward verification.
Transaction history snapshots add `counterpartyEnsChainId`; old unqualified ENS
labels are not used as verified history labels. User-authored contact/account
labels remain fixed labels for their stored addresses, not payment resolution.

### XNS profiles and recipients

For Ethereum profiles (chain ID 1), the account resolver includes the XNS
registry's `getName(address)` in the existing mainnet Multicall. It checks the
raw name against the XNS syntax and verifies it with `getAddress(string)`.
Chain 0 and other network-specific lookups skip XNS. The standalone reverse
resolver used for pasted addresses in Send remains unchanged.

Before parsing ERC-7828,
`useInteroperableRecipient` checks for two lowercase XNS labels separated by
`@`. Each label contains 1–20 ASCII letters or digits with optional single
internal hyphens. `lib/xnsResolution.ts` calls `getAddress(string)` with the
full name through the configured Ethereum mainnet client. The namespace in
`alice@eth` leaves the selected network unchanged. Missing records and RPC
errors block review. Input and network changes invalidate pending results.
XNS recipients skip ENS normalization, avatars and ENS history.

### ERC-7828 on Send

The Send page opts into ERC-7828 with `allowInteroperableNames`; shared recipient
hooks used by Unshield and other flows retain their existing plain-address/name
behavior. Accepted EVM forms include `name.eth@ethereum`, `name.eth@base`,
`name.eth@eip155:8453`, and raw `0x…@chain` addresses with optional uppercase
8-character `#checksum`. This does not add ERC-7831 colon syntax.

`lib/interoperableNames.ts` owns bounded parsing, normalization and canonical
ERC-7930 version-1 EVM serialization. A supplied checksum must match the first
four bytes of Keccak-256 over the binary payload excluding its version field.
Explicit `eip155:<chainId>` references parse locally. Readable labels resolve
through the configured mainnet client's authoritative `on.eth` resolver, using
ENSIP-10 wildcard `resolve` and ENSIP-24 `data(node, "interoperable-address")`.
Registry records must be exact, canonical EVM chain identifiers with no account
address. No local alias table or external name API replaces registry resolution.
Successful chain metadata is cached in memory for one hour, bounded to 128
entries and keyed by configured Ethereum RPC plus normalized label; failed
lookups are not cached. Account ENS names resolve on mainnet using the target
chain's ENSIP-11 coin type, without falling through to independent WNS/GNS/Mega
services based on their suffix. Unsupported namespaces, invalid checksums,
malformed data and missing target-chain addresses fail closed.

`useInteroperableRecipient` publishes the expected chain while resolving its
address, rejects delayed responses after input changes with a per-input epoch,
and masks provider error text. `useTransferRecipient` withholds a usable
address until the selected chain matches. A mismatch shows `RecipientChainNotice`
with an explicit Switch action. The action reuses the normal network change,
resetting amount, token and calldata. Known chain visibility, Bankr's registry
support flags, imported-Safe chains and bound-account restrictions use the same
`getVisibleChains`/eligible-chain set for the notice, pickers and Send gate.
No RPC URL from name metadata is installed or queried for an unknown network.

Before normal, sponsored or fallback Send, `useTransferSubmission` checks the
expected recipient chain against the selected token's chain. Existing background
transfer intake then pins that chain and destination/calldata in the normal
review request; signer authorization and execution are unchanged. Qualified ENS
names also supply their underlying name to the existing recipient-history notice.

`tests/network/erc7828Resolution.test.ts` checks configured-RPC routing, namespace
records, provider-scoped caching and coin types. Codec, all-account submission
and stale-response tests cover malformed inputs and wrong-network rejection.
`scripts/erc7828-runtime-qa.ts` exercises the built Send UI against disposable
Ethereum/Base Anvil nodes and a recording ENS fixture: mismatch/explicit switch,
amount reset, checksum and unsupported-network errors, out-of-order registry
responses, and correct Base address/chain in the pending review. It rejects the
review and verifies no transaction was broadcast. Screenshots and captures are
written to `/tmp/walletchan-erc7828-qa`.

### Resolution Priority

Automatic account lookup and **Refresh onchain names** select the first verified
name in this order — ENS → Basename → WNS (`.wei`) → GNS (`.gwei`) → XNS
(`label@namespace`) → MegaNames (`.mega`). Missing, invalid or mismatched
records fall through to the next service. Only the winning name can supply
an avatar. WNS and XNS have no avatar lookup.

Account lookup starts with Ethereum and Base reverse reads. ENS and Basename
keep their gateway-aware forward checks. If neither verifies, the first
Ethereum Multicall for verification computes WNS and GNS token IDs and checks
any XNS address. A second resolves the nonzero IDs in order. XNS alone needs
one direct read. A winning GNS name reuses its verified token ID for the avatar.
The MegaNames reverse read runs only if all earlier services miss or fail.

Cache misses and manual refreshes use the background-owned `account-identity`
port and `chrome/identity/resolutionQueue.ts`. The exact wallet-UI sender check
also applies to onboarding; page/content-script/browsing documents cannot use
this port. Each port subscribes to one address and chain. Jobs are deduplicated
across popup, sidepanel and onboarding, run at most two accounts concurrently,
and prioritize the active account ahead of queued row enrichment. Disconnect
removes demand; jobs with no subscribers are discarded before starting, and
running name lookups check demand before starting avatar enrichment. Already
sent requests may finish. The queue is bounded to 128 jobs.

`ensBatchIdentity.ts` constructs each chain's Multicall from exactly one account.
The compatibility array API partitions addresses before building calldata.
Both Viem client Multicall aggregation and HTTP JSON-RPC batching are explicitly
disabled, including forward checks, L2 fallbacks and NFT avatar follow-ups.
Verified names publish immediately, before avatar enrichment completes; each
account's final result updates independently. A fresh cache hit sends no RPC.

Closed account, connection and Safe-owner selectors resolve only their selected
account. Opening these pickers resolves visible rows using IntersectionObserver;
scrolling/filtering removes queued demand while all cached labels remain readable.
Send's closed recipient picker reads cached identities without querying every
other wallet account or saved contact. Seed selection derives locally, enriches
visible names, checks selected portfolios sequentially, and requires explicit
“Check all balances” for discovery across loaded candidates. Unchecked or unavailable balances
leave the balance area blank. These changes prevent explicit
cross-account request bundling; the same provider can still correlate separate
requests by timing or IP address.

Shared request address pills prioritize the local contact label, then a matching WalletChan
account's `displayName`, then the cached resolved name, then the caller's
contract/address label. Resolved avatars are available for wallet and external
addresses; Bankr/blockie fallbacks are restricted to addresses present in the
user's account list.

### Display Priority in AccountSwitcher

| Condition                       | Primary Name      | Secondary         | Tag                                |
| ------------------------------- | ----------------- | ----------------- | ---------------------------------- |
| Contact label exists            | contact label     | truncated address | account type                         |
| User-set displayName + ENS name | displayName       | truncated address | ENS name (gray tag) + account type   |
| User-set displayName, no ENS    | displayName       | truncated address | account type only                  |
| No displayName, ENS name exists | ENS name          | truncated address | account type only                  |
| No displayName, no ENS          | truncated address | (none)            | account type only                  |

### Architecture

```
AccountSwitcher / account and recipient pickers
  └── useEnsIdentities(addresses, chainId, demand)
        ├── ensIdentityCache.ts             # Compatible six-hour display cache
        └── ensIdentityRequest.ts           # One-address port subscription
              └── lifecycle/identityPorts.ts # Trusted UI validation
                    └── identity/resolutionQueue.ts # Shared, bounded demand
                          └── ensBatchIdentity.ts    # One-account calldata
                                └── ensUtils.ts      # Non-batching clients
```

### Cache

- **Storage key**: `ensIdentityCache` in `chrome.storage.local`
- **TTL**: 6 hours per entry. Expired complete identities remain visible while
  the UI refreshes them in the background; expiry does not blank names or avatars.
  Partial name hints still wait for verification. This display cache does not
  authorize payment-address resolution.
- **Schema**: `Record<chainId:lowercaseAddress, { name, avatar, resolvedAt, needsAvatar?, reverseVersion? }>`
- **Forward-name hint**: Add contact may write `needsAvatar: true`; the next
  lookup verifies it before fetching its avatar. A failed check triggers reverse lookup.
- **Manual refresh**: **Refresh onchain names** in Account settings skips the cache, including partial contact hints.

### Remote Image Sanitization

Identity avatars, dapp favicons, and token logos are untrusted metadata. Remote
HTTP(S) images are never rendered while a background fetch is pending; the UI
uses an inert pixel until `avatarImageCache.ts` has produced a safe raster.

- `remoteImagePolicy.ts` accepts public HTTPS on the default TLS port with no
  URL credentials. It rejects reserved/private IPv4, IPv6, IPv4-mapped IPv6,
  localhost/local hostname suffixes, `.test`, `.invalid`, and `.onion`.
- The background follows at most three redirects manually, revalidates each
  target, and omits credentials/referrers. It permits explicit raster MIME
  types; misconfigured `application/octet-stream` responses must additionally
  carry a recognized JPEG, PNG, GIF, or WebP byte signature. SVG and other
  document bytes remain rejected before decoding.
- Downloads are streamed under 2 MiB, decoded to pixels, resized to at most
  128×128, re-encoded as WebP under 512 KiB, and cached for 14 days. The cache
  is limited to 200 entries / 5 MiB and only two remote image fetches may run at
  once. `chrome.storage.local` is the only cache read by renderers; legacy
  DOM-localStorage mirrors are purged and never read.
- Decode/fetch failure stays inert and falls back to the normal letter/blockie
  treatment; it never falls back to rendering the untrusted remote URL.
- `SafeImage.tsx` is the shared renderer primitive for metadata-controlled
  images. Packaged image paths and bounded raster data are allowed directly;
  public HTTPS stays inert until the background returns re-encoded bytes.
- `useSafeImageSources` shares sequential primary/fallback loading across
  `SafeImage`, `DappSiteIcon` and `Dapp3SiteIcon`. Fallback fetches start only
  after primary fetch/decode or DOM loading fails. Source changes cannot paint
  the prior site's resolved image. Cache/transport failures use existing local
  placeholders and do not block wallet actions.
- `browserFavicon.ts` builds only same-extension Chromium `/_favicon/` cache
  URLs for bounded credential-free HTTP(S) pages. It never fetches a page or
  constructs a public lookup URL; Firefox/non-extension previews return no
  browser-cache source. RPC settings project only the already-filtered provider
  hostname, never RPC paths, query strings or credentials.
- `remoteImagePolicy.ts` rejects Google favicon-service URLs, including legacy
  saved metadata and redirect targets, before privileged fetches. Pending
  requests, history, permissions, bookmarks and image-cache schemas are unchanged;
  existing users need no migration. Explicit directory logos and safe
  site-supplied imagery still use the bounded raster pipeline.
- `tests/preview/faviconPrivacy.test.ts` checks actual React image primitives in
  Chromium with captured image-cache messages and blocked external requests.
  `tests/avatar/faviconPrivacy.test.ts` covers legacy lookup rejection and
  browser-cache URL/unsupported-browser behavior.
- `tokens/nftMetadata.ts` resolves onchain tokenURI metadata under the same public
  HTTPS and manual-redirect policy. JSON is streamed under 256 KiB, inline
  data/name/description fields are bounded, and SVG/HTML image markup is
  discarded. NFT previews then use `SafeImage` rather than a raw iframe.

### RPC Configuration

`ensUtils.ts` reads user-configured RPCs from `chrome.storage.sync` (`networksInfo`), falling back to `DEFAULT_NETWORKS` defaults. This ensures ENS, WNS/GNS, XNS and MegaNames resolution uses the same RPC endpoints configured in Settings → Chains. MegaNames uses the user's MegaETH RPC (chain 4326, default `https://mainnet.megaeth.com/rpc`). WNS/GNS resolution uses the user's Ethereum mainnet RPC and the service contracts configured in `src/utils/wei.ts`.

### Files

| File                                      | Purpose                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `src/lib/ensUtils.ts`                     | ENS/Basename/WNS/GNS/Mega name + avatar resolution, `resolveEnsIdentity()`  |
| `src/lib/ensBatchIdentity.ts`             | Per-chain Multicall3 reverse-name and avatar-record resolution              |
| `src/lib/xnsResolution.ts`                | XNS registry, name validation and forward checks                              |
| `src/lib/ensIdentityCache.ts`             | Cache read/write, worker subscription, and forward-name hint seeding              |
| `src/utils/wei.ts`                        | Wei/Gwei Name Service SDK — forward/reverse `.wei` and `.gwei` resolution   |
| `src/utils/mega.ts`                       | MegaNames utility — ABI, constants, `isMega()` for `.mega` resolution       |
| `src/hooks/useEnsIdentities.ts`           | React hook: loads cache, resolves stale entries, exposes `refreshAddress()` |
| `src/components/AccountSwitcher.tsx`      | Integrates hook, renders ENS avatars/names/tags                             |
| `src/components/AccountSettings.tsx`      | Refresh onchain names                                                       |

### ENS L2 reverse lookup resilience

Individual and batched identity lookups fall back to the official L2 reverse
registrar when the mainnet Universal Resolver returns no name or its gateway
fails. This is restricted to the documented Base, Optimism, Arbitrum, Linea,
and Scroll mainnet deployments, uses configured RPCs with bounded transport,
checks the registrar coin type, sanitizes the name, and requires same-chain
forward verification. Saved account/contact mainnet profile selection is unchanged.
Old negative cache entries on these chains expire on read; new results carry
reverseVersion 2. Registrar deployments are pinned from the ENS reverse registrar
documentation and must be reviewed if ENS changes them.
