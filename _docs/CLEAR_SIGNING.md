# Clear Signing (ERC-7730)

The extension renders a human-readable view of transactions and EIP-712 signatures whenever an [ERC-7730](https://eips.ethereum.org/EIPS/eip-7730) descriptor is available for the target contract. The raw decoded view (`CalldataDecoder` / `TypedDataDisplay`) stays in the DOM, collapsed underneath the clear-signed card as **"Show raw details"**, so users can always inspect the underlying calldata. Single ERC-20 approval transactions are the exception: `ERC20ApproveDisplay` is already the purpose-built clear surface, so the generic descriptor card is suppressed there.

## Local registry

The website compiles a bounded archive of the [Ethereum registry](https://github.com/ethereum/clear-signing-erc7730-registry)
into one snapshot. It resolves includes, applies the guarded DAI expiry override
where applicable, and preserves ordered candidates for each deployment and kind.
The existing descriptor endpoint remains available to older extensions.

The extension ships a gzip baseline. To regenerate it with the website snapshot
builder installed, run from the repository root

```sh
pnpm --filter @walletchan/website exec tsx scripts/build-clearsigning-bundle.ts ../extension/public/clear-signing.json
gzip -n -9 -f apps/extension/public/clear-signing.json
```

Only the dedicated alarm checks for updates. It first fires after 5–10 minutes
and repeats hourly. The store skips checks for 24 hours after success and backs
off for an hour after failure. A conditional GET to
`/api/clearsigning/snapshot` sends only the public content revision as an ETag.
A 304 keeps the current data. A 200 must pass the 8 MiB response bound, schema,
SHA-256, timestamp and deployment checks. A single IndexedDB write replaces the
record. Failed refreshes retain the last valid data. The website revalidates its
snapshot daily on traffic, so new upstream entries can take multiple cycles.

## Resolution flow

The existing `GET_CLEAR_SIGNING_DESCRIPTOR` handler checks the preference,
then consults the newest valid packaged or IndexedDB snapshot. Lookup never
waits for a download. Direct candidates take priority. On a miss, proxy discovery
uses the configured RPC and repeats the lookup locally for the implementation.
The UI and Activity retain their built-in fallbacks. If all sources fail, the
ordinary raw view remains available.

Lookup disambiguation:

- **Calldata**: `(chainId, to, selector)` → match `display.formats[signature]` whose 4-byte selector equals `calldata[0..4]`.
- **EIP-712**: `(chainId, domain.verifyingContract, encodedTypeString)` → match `display.formats[encodedTypeString]` whose encoded type string equals the typed-data's primaryType expansion.

The registry uses **full canonical signatures** (e.g. `"exactInput((bytes path, address recipient, uint256 amountIn, uint256 amountOutMinimum) params)"`) as keys, not 4-byte selectors. The extension computes the selector from the signature at match time.

Before rendering a registry descriptor, the popup verifies the descriptor context:

- **Calldata** descriptors must contain a deployment for the current `(chainId, to)` address. Proxy-resolved descriptors get the proxy appended to that deployment list by the background resolver.
- **EIP-712** descriptors must bind to the current typed-data domain. `context.eip712.deployments` is checked against `domain.chainId` + `domain.verifyingContract`; `context.eip712.domain` values are exact-matched; `context.eip712.domainSeparator` is recomputed with viem and compared when present.

After ABI/EIP-712 decode, runtime guards run before rendering. `required` paths
must resolve. Fields with default/`always` visibility must resolve; `optional`
fields may be omitted. `excluded` paths are filtered from display when present.
`visible.mustMatch` fields validate hidden assertions and suppress clear signing
if the assertion fails.

## CoW Protocol orders

`lib/clearSigning/cowOrder.ts` supplies a presentation-only EIP-712 profile for
CoW settlement orders on Base (8453), pinned to
`0x9008d19f58aabd9ed0d60971565aa8510560ab41`. Other networks retain raw typed-data
review until their deployment/native-asset mapping is reviewed and added.
The profile requires the exact `Gnosis Protocol` / `v2` domain, signed/request
chain equality, canonical domain schema/hash and the canonical ordered
12-field `Order` schema. Additional domain/message/type fields, unsupported
flags, malformed scalars, zero amounts, overflowing sell-plus-fee amounts and
invalid native-asset positions suppress the friendly profile. Missing
`EIP712Domain` uses the canonical inferred domain; a supplied schema must match.

After the existing enabled-setting check, CoW-looking `Order` payloads use the
local guard and local profile, even if a registry descriptor is available. This
is an intentional exception to registry-first resolution. Registry and proxy metadata
cannot weaken protocol recognition or hide a signed fee. A rejected profile
falls back to `TypedDataDisplay`; it does not reject or authorize signing.
Recognition establishes the signed protocol, not the requesting website's
identity or order safety. The real origin remains visible.

The renderer pairs each amount with its chain-qualified token, treats the
CoW `0xeeee…` sentinel as native only for buys, and resolves zero receiver to
the pinned signer without mutating the signed message. Sell orders show
Sell amount / Minimum received; buy orders show Maximum sold / Buy amount.
Partial orders show full-order limits and explicit partial-fill wording.
Nonzero signed fees are separate sell-token amounts (full-order fees for
partial orders); nonstandard Balancer Vault balance modes remain visible.
The appData commitment, default balance modes, raw message, domain, types and
hashes remain accessible through Advanced details; no appData metadata is
fetched or interpreted. A zero signed fee does not claim zero total fees.

The shared token renderer retains logos, fiat estimates and contract hover/focus
disclosure. Missing token metadata shows base units plus the token address.
CoW amounts opt out of unlimited-approval sentinel formatting. Every shortened
amount exposes full precision on hover/focus; clear-signing dates include
seconds and the viewer's local timezone. Descriptor results and token metadata/
prices are bound to the current payload/asset so old asynchronous results cannot
decorate a different request or token.

QA: `tests/clearSigning/cowOrder.test.ts`, existing clear-signing tests and
`node scripts/cow-order-qa.mjs` against `pnpm dev:preview`. The synthetic browser
matrix mounts the production signature review for private-key, seed, Bankr,
Ledger and Trezor props plus reject-only Safe/view-only cases in both themes.
It does not replace actual signing or real-device Ledger/Trezor QA.

## Supported field formats

| Format         | Behaviour                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------ |
| `raw`          | Render verbatim (address copy / numeric monospace based on type).                          |
| `addressName`  | Resolve ENS / eth.sh / chain explorer label, fall back to truncated address + copy. Supports `params.senderAddress` aliases to display `@.from`. |
| `interoperableAddressName` | Best-effort ERC-7930/EVM address extraction, then the same address display path as `addressName`. |
| `tokenAmount`  | Look up token from `params.token`, `params.tokenAddress` (legacy built-in alias), or `params.tokenPath`; supports `params.chainId`, `params.chainIdPath`, `params.threshold`, `params.message`, descriptor `metadata.token`, native sentinels, and descriptor maps. Missing token data renders the raw amount instead of guessing native currency. |
| `amount`       | Native coin amount with chain symbol.                                                      |
| `date`         | Convert timestamp values to local date strings. `blockheight` currently falls back to raw because it needs an async chain lookup. |
| `unit`         | Apply `params.decimals` + `params.base` (`%`, `s`, …); `params.prefix` uses SI prefixes (`k`, `M`, …). |
| `duration`     | Format a seconds value as `HH:MM:ss`.                                                     |
| `enum`         | Resolve enum maps from inline params or `$ref` descriptor references.                      |
| `chainId`      | Show the known chain name when available, otherwise the numeric chain ID.                  |
| `tokenTicker`  | Resolve an ERC-20 ticker/logo from a token address and optional chain ID.                  |
| `nftName`      | Partial support: renders collection + token ID when supplied; no NFT metadata fetch yet.   |
| `calldata`     | Embedded inner call — recursively renders the inner contract's descriptor as a nested `ClearSigningView`. Falls back to a "no descriptor" card (callee + value + selector + truncated bytes) when the inner contract isn't in the registry. |

Unknown / unsupported formats fall through to `raw`, which always renders something safe.

## Field references

Registry descriptors often define reusable field templates under
`display.definitions` and reference them from a format field with `$ref`, e.g.
`"$.display.definitions.sendAmount"`. `applyFormat.ts` resolves these refs
before rendering: the referenced field supplies defaults such as `label`,
`format`, and shared `params`, while the concrete field keeps its own `path`,
`visible`, and any overriding params.

Params may also reference descriptor constants, such as
`params.nativeCurrencyAddress: ["$.metadata.constants.addressAsEth"]`. The
renderer resolves those constants and treats matching token addresses
(`0xeeee…` / zero address sentinels) as native currency for `tokenAmount`.
Descriptor maps (`{ "map": "$.metadata.maps.foo", "keyPath": "#.bar" }`) are
resolved at render time after calldata / EIP-712 fields have been decoded.
If a map reference cannot resolve for the current payload, the descriptor is
treated as non-applicable and clear signing is suppressed.

Fields can provide either `path` or literal `value`. Literal values render
through the same formatter path as decoded values. `display.formats[*].intent`
and `interpolatedIntent` are both supported; interpolation uses the matching
field formatter where possible and falls back to raw text for unknown paths.

Field and param paths resolve against two roots:

- `#` / bare paths resolve against decoded calldata args or the EIP-712
  `message` object.
- `@` resolves against the transaction/signing envelope. For calldata, `@.to`
  is the call target, `@.from` is the sender when available, and `@.value` is
  the native value attached to the call. For EIP-712, `@.to` is
  `domain.verifyingContract` and `@.from` is the signer address. This matters
  for descriptors like Circle's `TransferWithAuthorization`, where
  `params.tokenPath: "@.to"` means "format this amount in the verifying
  contract token", not the message recipient.

## Nested calldata (`calldata` format)

Some contracts pass another contract's calldata as a parameter — Safe's `BatchExecutor.batchExecute(calls[])` is the canonical example. ERC-7730 covers this with the `calldata` field format, and `applyFormat.ts` + `ClearSigningView.tsx` handle it natively:

- The value at `field.path` is interpreted as the embedded calldata bytes.
- `params.callee` (literal) or `params.calleePath` (resolved against the same decoded args) tells the renderer the inner contract address.
- `params.chainId` / `params.chainIdPath` can override the chain used for the nested descriptor lookup.
- `params.amount` / `params.amountPath` is an optional native-value attached to the inner call. Renders as a native-coin row in the fallback card.
- `params.spender` / `params.spenderPath` is threaded into the nested view as `@.from`, so inner descriptors can display the effective sender/spender correctly.
- `params.selector` / `params.selectorPath` covers descriptors whose embedded bytes lack their own 4-byte function selector — the supplied selector is prepended to `data` before the nested view runs its signature match. Validates to exactly 4 bytes (8 hex chars); malformed values are ignored, leaving the data untouched.
- When `field.path` iterates (contains `[]`, e.g. `calls.[].data`), the renderer **zips** path / calleePath / amountPath / spenderPath / selectorPath by index — each inner call gets paired with its own callee + sender + value + (optional) selector.
- Each inner call renders as a full-width nested card with a numbered header (`1 / 3 — Transaction`) when there's more than one.
- Recursion is depth-capped at `MAX_NESTED_DEPTH = 3` (Safe → Multicall → ERC-20 covers realistic stacks); anything deeper short-circuits to the raw fallback.
- The recursive lookup re-enters `resolveDescriptor(chainId, inner-to)` and re-runs the full match → decode → render pipeline, so every clear-signing capability available at top level (address labels, token amounts, eth.sh, etc.) automatically works inside nested calls.

**No-descriptor fallback (`RawNestedCalldataFallback` + `InlineCalldataRow`):** when the inner call's contract has no descriptor (and isn't a proxy that resolves to one), the renderer falls through to a flat row stack — To, Value (when non-zero), and a `Calldata · [functionName] ›` row that uses the local `decodeRecursive` for the function-name pill and reveals the decoded params inline on click. Mimics the parent card's label-left / value-right rhythm with a thin left-border accent instead of card chrome, so it reads as a continuation rather than a card-in-card. The function-name lookup runs Phase-1 local decode then Phase-2 ABI upgrade in the background.

**Midnight shadow tone-down:** in Midnight theme, nested `ClearSigningView` cards (depth > 0) render with `boxShadow="none"`. Stacking luminous shadows 2–3 levels deep otherwise glows like a tower. Bauhaus keeps its hard shadows at every depth — they're part of the aesthetic and don't accumulate the same way.

Reference descriptor: [`registry/safe/calldata-BatchExecutor.json`](https://github.com/ethereum/clear-signing-erc7730-registry/blob/master/registry/safe/calldata-BatchExecutor.json).

## Proxy fallback (`chrome/network/proxyResolver.ts`)

The registry indexes contracts by their *deployed* address. For directly-deployed contracts (Uniswap router, Permit2, the Safe singleton itself) that's exact. For **proxies**, it's not — every Safe is a unique `SafeProxy` at a unique address, every OZ Transparent / UUPS upgradeable contract is a per-instance proxy. The registry can't enumerate millions of them.

`resolveProxyImplementation(chainId, address)` runs whenever a direct local lookup misses. It reads three storage slots in parallel via `eth_getStorageAt` on the user's configured RPC and returns the first matching implementation:

| Pattern | Detection | Source |
|---|---|---|
| **EIP-1967 logic** | `keccak256("eip1967.proxy.implementation") - 1` slot, last 20 bytes | OZ Transparent, UUPS, most modern upgradeable proxies |
| **EIP-1967 beacon** | beacon slot → one follow-up `implementation()` call on the beacon contract | OZ beacon proxies |
| **Safe** | literal slot 0 (Safe `Proxy` stores its singleton there) | every Safe deployed via `SafeProxyFactory` |

EIP-1967 / beacon take priority over Safe slot 0 — slot 0 is the first declared storage variable on many non-Safe contracts (ERC-20s, LP pairs, etc.) and would otherwise yield a garbage "implementation" address. A `looksLikeRealAddress` heuristic on slot 0 (require ≥5 non-zero nibbles in the leading 20) further rejects values that look like packed booleans or small integers.

Implementation matches are cloned before binding the proxy deployment. A bounded in-memory cache shares RPC results for up to one minute per client and address, including misses. Changing RPC clients isolates earlier results.

Patterns NOT covered yet: ERC-1167 minimal proxies (bytecode pattern, would need `eth_getCode` + regex), EIP-2535 Diamond (per-selector facets, would need a `facetAddress(selector)` lookup per inner call). Add when a real registry entry needs them.

## Path resolution

Paths inside `fields[].path` use dot notation, array indexing, and byte slicing:

| Path syntax            | Meaning                                                          |
| ---------------------- | ---------------------------------------------------------------- |
| `params.amountIn`      | `params` field → `amountIn` field                                |
| `path[0]` / `path.[0]` | First element of an array.                                       |
| `path[-1]` / `path.[-1]` | Last element of an array.                                      |
| `details[]` / `details.[]` | Iterate every element; subsequent `fields[]` apply per element. |
| `recipients.length`  | Length of an array, useful in `interpolatedIntent`.             |
| `params.path[0:20]` / `params.path.[0:20]` | Slice the first 20 bytes of a `bytes` value (token-in address). |
| `params.path[-20:]` / `params.path.[-20:]` | Slice the last 20 bytes (token-out address). |

Byte slicing also works on numeric ABI values. This is needed for aggregators
such as 1inch that pack an address into the low 160 bits of a `uint256` and
refer to it with paths like `token.[-20:]`.

## Built-in client-side descriptors (`lib/clearSigning/builtinDescriptors.ts`)

The local registry is keyed on `(chainId, contract address, selector/EIP-712 type)` — fine for per-app contracts (Permit2, Uniswap router, etc.) but useless for "every ERC-20 ever deployed." Rather than seeding the registry with thousands of identical entries, we synthesize a generic ERC-7730 descriptor on demand for well-known calldata function selectors.

Today's built-in selectors:

| Selector     | Function                                | Synthesized fields           |
| ------------ | --------------------------------------- | ---------------------------- |
| `0xa9059cbb` | `transfer(address to, uint256 amount)`  | Amount (tokenAmount), Recipient (addressName) |
| `0x095ea7b3` | `approve(address spender, uint256 amount)` | Amount (tokenAmount), Spender (addressName)   |
| `0x8d80ff0a` | `multiSend(bytes transactions)`         | Per-inner-call (calldata) — see "MultiSend custom unpacking" below |

Adding a new selector is two lines: add it to `BUILTIN_SELECTORS` and add a `case` in `getBuiltinCalldataDescriptor`. Inline summaries (below) and the batch CallCard's built-in expanded layout key off the same `isBuiltinCalldataSelector(call.data)` predicate, so they activate automatically.

The synthesized `tokenAmount` field uses `params.tokenAddress` (hardcoded to the call target — the token IS the contract being called). `applyFormat.ts` also supports the ERC-7730-native `params.token` spelling, so registry descriptors and WalletChan built-ins both resolve symbol / decimals / logo / price through the same path.

### MultiSend custom unpacking

Safe's `MultiSend` / `MultiSendCallOnly` takes a single `bytes transactions` argument that's a custom **packed** concatenation of `(operation:1, to:20, value:32, dataLen:32, data:dataLen)` tuples — not standard ABI. Two hooks make it work end-to-end:

1. `multiSendDescriptor()` in `builtinDescriptors.ts` synthesizes a descriptor with one `calldata` field at `transactions.[].data` (zipped with `transactions.[].to` callee + `transactions.[].value` amount).
2. `decodeForDescriptor.ts` post-processes viem's standard decode: when the format key matches `MULTISEND_FORMAT_KEY` and `transactions` is still a raw hex string, `unpackMultiSendTransactions()` walks the packed bytes into `[{operation, to, value, data}, …]` and overwrites the field. Returns null on any structural mismatch — caller silently falls through to "no match" rather than rendering garbage.

From there the existing recursive nested-calldata pipeline takes over: each inner call mounts its own `ClearSigningView`, runs the full descriptor lookup (registry → proxy fallback → built-in → InlineCalldataRow fallback), and renders as a numbered "1 / N — Call" nested card. The same selector also lets the raw `decodeRecursive` Strategy 3 fire (since it's structurally valid at any depth — see `lib/decoder/index.ts`), so even outside clear-signing the inner txs unpack in the raw decoder view.

## Inline batch summary (`hooks/useErc20InlineSummary.ts`)

For ERC-5792 batches, every per-call `CallCard` header runs `useErc20InlineSummary(to, data, chainId)`. When the calldata matches a built-in selector, it returns a structured `{ mode, prefix, amount, symbol, logoUrl, middle, recipient, recipientAvatarSrc, recipientAvatarKind }` summary that `BatchTransactionConfirmation` renders as e.g. **"Send 100 [USDC icon] USDC to vitalik.eth [avatar]"** or **"Approve unlimited [USDC icon] USDC to AugustusV6"**.

Recipient resolution priority: own account label → ENS/Basename/WNS/GNS/Mega → eth.sh contract label → truncated `0xabcd…1234`. `MAX_UINT256` / `MAX_UINT160` (Permit2) approvals render as **"unlimited"** with a hover tooltip.

When the inline summary fully resolves on a CallCard, the duplicated descriptor card is suppressed in the top-of-screen `BatchClearSigningSummary` (no point rendering the same recipient + amount twice) and the trailing contract-address chip on the collapsed header is hidden as redundant.

## Editable approve amounts on batch CallCards

Approve CallCards reuse the single-tx `ERC20ApproveDisplay` component (pencil icon next to the amount, same edit/save UX). The component takes an optional `onSaveCalldata?(data) => Promise<{success, error?}>` prop:

- **Single-tx** (default): writes via `updatePendingTxRequestData(txId, newData)` to `pendingTxRequests`.
- **Dapp-initiated batch**: `BatchTransactionConfirmation` supplies a handler that sends `updateCallInPendingBatch` (mutates `params.calls[i].data` in `pendingBatchTxRequests`).
- **Cross-dapp batch**: `CrossDappBatchConfirmation` supplies a handler that sends `updateCallInCrossDappBatch` (mutates `entries[i].tx.data` in `crossDappBatch`).

Downstream propagation comes for free: sign-time handlers (`handleConfirmBatchTransaction` for Bankr ERC-7821, `handleConfirmBatchTransactionPK` for PK/Seed auto-sequential, `handleConfirmCrossDappBatch`, and any future EIP-7702 atomic path) all re-fetch the latest storage snapshot at sign time. The popup's storage listener pushes the fresh request into the confirmation; `AssetChangesDisplay` re-fires on its data-keyed effect (`batchCallsKey = to|data|value` per call), `MultiTxGasEstimateDisplay` re-fires on `to + data` per tx. No per-handler plumbing required.

## Tx-confirmation surfaces wired

| Surface                                                | Insertion                                                   |
| ------------------------------------------------------ | ----------------------------------------------------------- |
| `TransactionConfirmation.tsx` (single dapp tx)         | Above `CalldataDecoder`, passes `defaultCollapsed` down. Suppressed for single ERC-20 approvals because `ERC20ApproveDisplay` already owns that UI. |
| `BatchTransactionConfirmation.tsx` (ERC-5792 batch)    | Inline summary on every CallCard header; `BuiltinExpandedContent` swaps in `ERC20ApproveDisplay` for approves (full editor) and `ClearSigningView` for other built-ins, with TO + raw decoder + digest collapsed behind a single "Calldata" disclosure. Non-built-in calls render a top-of-screen `BatchClearSigningSummary` card per call. |
| `CrossDappBatchConfirmation.tsx` (user-assembled)      | Inherits via the wrapped `BatchTransactionConfirmation`; provides its own `onEditCallData` override to route through `updateCallInCrossDappBatch`. |
| `SignatureRequestConfirmation.tsx` (EIP-712 typed)     | Above `TypedDataDisplay`; raw struct collapses on hit.      |
| `TxDetailModal.tsx` (Activity tab)                     | Renders the submitted tx's stored `clearSignedMeta`; ERC-7715 revoke txs reuse `erc7715PermissionRevokeMeta` to show the delegated-permission revoke summary above raw calldata. |

`personal_sign` / `eth_sign` are intentionally out of scope — they have no contract context, so clear signing doesn't apply.

## Privacy

The registry service receives no per-contract queries from this extension. Configured RPC, label and token metadata services can still see their own lookups. Disabling clear signing skips resolution and stops scheduled downloads.

## Adding a new descriptor

We don't host our own registry. To get a new contract covered:

1. Author a descriptor following the [ERC-7730 spec](https://github.com/ethereum/clear-signing-erc7730-registry/tree/master/specs).
2. Submit a PR to [`ethereum/clear-signing-erc7730-registry`](https://github.com/ethereum/clear-signing-erc7730-registry).
3. Once merged, the website API picks up the new descriptor through its automatic daily index revalidation on traffic. No website redeploy or extension release is required. Allow for the API/extension caches described above when testing an address that previously missed.

## Shared address-label cache (`lib/ethShLabelsCache.ts`)

Clear-signing surfaces resolve contract labels via [eth.sh](https://eth.sh). Six different surfaces consult labels (single-tx info card, single-tx approve spender row, batch CallCard inline summary, expanded descriptor card, EIP-712 address fields, calldata-decoder address params) — calling the API directly from each would multiply requests for the same address.

`getEthShLabels(address, chainId)` is the single entry point. Three layers:

1. **In-memory `Map`** — instant repeat lookups inside one popup mount.
2. **In-flight promise dedup** — concurrent sibling fetches share one network round-trip.
3. **`chrome.storage.local` cache** at `ethShLabels:{chainId}:{address}` with a 7-day TTL. Empty arrays cache too (a known-no-label address doesn't re-hit the API on every reopen).

Token metadata (`fetchTokenInfo`) and per-token logos (`getCachedTokenLogo`) follow the same in-flight + chrome.storage TTL pattern, with token data cached for 30 days (immutable on-chain). Image bytes resolved by either are funneled into the shared `ensAvatarImageCache` (OffscreenCanvas → data URL) so cold reopen paints synchronously.

## Storage keys

Documented in `_docs/STORAGE.md`:

- `walletchan-clear-signing-v1` — public IndexedDB snapshot. Legacy `cs:desc:*` records are ignored and remain eligible for normal expiry and opt-out cleanup.
- `cs:enabled` — boolean opt-out flag (default `true`).
- `ethShLabels:<chainId>:<address>` — eth.sh contract labels (7d TTL, empties cached).
- `tokenInfo:<chainId>:<address>` — ERC-20 name/symbol/decimals (30d TTL).
- `tokenLogo:<chainId>:<address>` — token logoURI (30d TTL).

## Threat model

Descriptors are public, non-authoritative metadata. A malicious or buggy descriptor could mislabel a transaction. Mitigations:

- Raw decoder always remains accessible underneath ("Show raw details").
- Asset Changes simulation (`AssetChangesDisplay`) is unaffected by descriptors — it runs onchain and shows the ground-truth balance deltas.
- The opt-out toggle lets users disable clear signing entirely.
- The registry has automated CI (schema + ABI consistency + deployment verification) and maintainer review; we trust this for v1.

A future iteration may add per-descriptor attestation checks (ERC-8021), but that's out of scope today.
