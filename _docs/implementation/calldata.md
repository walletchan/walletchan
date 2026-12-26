# Call decoding, clear signing and permissions

## Known ERC-20 calldata encoding protection

`lib/calldataValidation.ts` checks exact static argument length and zero upper
12 bytes of address slots for approve, transfer, transferFrom, increaseAllowance,
decreaseAllowance, and legacy increaseApproval/decreaseApproval. Injected and
WalletConnect single/batch validators apply this policy before request intake;
contract initcode and unknown selectors remain outside this selector policy.
The existing single/batch review guard also blocks malformed queued requests.
Canonical legacy allowance mutations participate in simulation approval-intent
analysis, with verified final allowance read through the existing projection.
Transaction bytes are never silently repaired. See
[LEGACY_APPROVAL_PADDING.md](../LEGACY_APPROVAL_PADDING.md) for reproduction and QA.

### Calldata Decoder

Transaction calldata is decoded using the eth.sh API:

- **API**: POST `https://eth.sh/api/calldata/decoder-recursive` with `{ calldata, address, chainId }`
- **Component**: `CalldataDecoder.tsx` with Decoded/Raw tab toggle
- **Native send preview**: `NativeCalldataDecodeModal.tsx` composes
  `ClearSigningView` + `CalldataDecoder` from the send form before the pending
  tx is created. It is hidden while the same native calldata is marked as a
  contract deployment because deployment bytecode has no recipient contract to
  resolve clear signing or ABI decoding against.
- **Parameter display**: Color-coded by type (addresses=blue with labels, numbers=gold, bools=green/red, bytes=muted)
- **Fallback**: Raw hex if decode fails or for contract deployments (no `to` address)

### Explorer address labels

Settings → Enhance Block Explorers → Address book labels is a separate
device-local preference, enabled by default. On allowlisted Etherscan and Blockscout origins, including same-origin tables,
the isolated content script matches address and token links and address
headings against saved contacts, then account display names, then complete
cached Ethereum profile names for wallet accounts only. Blockscout address
entities provide the full hash even when a row shows only a public name.
Blockscout keeps the badge beside the full address before Copy. Etherscan
places it after the native tags. Linked rows reuse the address
destination for the badge and skip icon-only shortcuts and tab counts.
The script observes
page and storage changes without RPC or public label lookups. Closed shadow
roots keep names out of page markup, but sites can infer membership from
the inserted badges. The switch applies even while locked.

### Block Explorer Transaction Decoder

The all-sites `inject.js` content script recognizes top-frame `/tx/<hash>`
paths, resolves the source against the normalized built-in/custom network
registry, and inserts a style-isolated tab selector at the start of the
explorer's native Input Data value column. On Blockscout it mounts in the
Raw input snippet when View details opens and remounts after collapse and
reopen. The separate Decoded input data row stays intact. Exact alternate
origins in `BLOCKSCOUT_TRANSACTION_ORIGINS` use the resolved chain RPC and
leave default explorer links unchanged. The WalletChan tab includes the
wallet mark, is selected by default, and replaces the native panes while
selected. Its iframe uses a left-aligned 52% technical reading column up to 880px,
then returns to full width below 900px. The site-derived tab label (`Etherscan`,
`BaseScan`, and so on) restores the explorer's exact raw/decoded input panes
and controls when selected.

Settings shows an **Enhance Block Explorers** destination immediately after
Security. Its dedicated screen owns a default-on switch. The synced
`explorerEnhancementsEnabled` preference treats only
the exact boolean `false` as disabled. Content scripts read it before resolving
an explorer page, observe changes live, and remove an existing embed when it is
turned off; while disabled they perform no explorer resolution, iframe creation,
or transaction RPC work.

Because WalletChan is the initial view, `explorer.html` is created during the
recognized transaction-page mount and begins the configured transaction RPC,
clear-signing descriptor, token-metadata, and calldata-decoder work. The iframe
starts at its compact loading height and reports the intrinsic React-root
height through the explorer-only background relay. Returning to WalletChan
after viewing the site tab reuses the already resolved iframe rather than
repeating initial RPC work.

The content script observes DOM changes and also polls the current URL at a
low frequency, so History API navigation from an address/search page into a
transaction works even when the explorer does not emit `popstate`, `hashchange`,
or a useful DOM mutation at the URL boundary. A recognized transaction waits
for the native Input Data container rather than falling back to the top of the
page. Late or replaced transaction markup is detected, detached controls are
remounted, and native content plus frame-message listeners are restored or
removed during navigation.

`components/ExplorerTransaction/` resolves the explorer to `{ chainId, rpcUrl }`,
checks `eth_chainId`, fetches the exact `eth_getTransactionByHash` record, and
requires the returned hash and bounded transaction fields to match before
rendering. The panel reuses `ClearSigningView` and `CalldataDecoder`, supports
loading/error/retry states, and treats empty calldata and contract creation
explicitly. ERC-7821 self-batches take the same `decodeErc7821Batch` → shared
`BatchCallsSummary` path as Activity transaction details, replacing the opaque
outer `execute` action and calldata with individually labeled, collapsible
inner calls. Safe `execTransaction` calldata now reuses the execution ABI in
`safe/executionData.ts`, the bounded `safe/multiSend.ts` decoder, shared Safe
risk warnings, and the same batch call cards. Single CALLs and complete CALL-only
MultiSend payloads become individual readable actions; outer execution details
remain available in a disclosure. This is input decoding, not proof of contract
identity or successful execution. Unknown delegatecalls and malformed/unsupported
batches retain the generic decoder, and decoding never grants a deployment-risk
exemption. The explorer projection suppresses each call's calldata digest
because the adjacent native explorer tab already owns raw-data verification;
Activity and confirmation consumers retain the digest. Across all three
surfaces, an expanded call is the sole bordered surface owner; its nested
decoded/raw calldata view uses the shared flat variant without another card
edge. Ordinary transactions lead with the same heading-free
Action/Payment summary adapted from transaction details. The decoded
function name updates that summary even when no clear-signing descriptor
matches. When clear signing resolves, its verified parameters render inside
that same surface directly after Action and before Payment. The explorer's
existing transaction context remains the contract authority, so the embed does
not repeat a Contract row. Decoded/raw calldata starts expanded in a separate,
collapsible technical surface. No transaction,
signature, or account operation is available from this read-only surface.

Because `explorer.html` is an embedded, web-accessible extension document, it
is not a trusted wallet UI. `chrome/explorerTransaction/messageRouter.ts` is a
pre-audience, public-metadata-only exception for the exact explorer document.
It re-resolves Chrome-attested `sender.tab.url` against configured explorers
and requires the
message chain ID to match before allowing only calldata descriptor lookup or
public token metadata, plus the token-bound resize/dismiss relay carrying no
transaction data. All wallet, account, auth, history, and signing routes
continue to fail the main audience gate.

### Clear Signing Descriptors

`ClearSigningView` renders ERC-7730-style descriptors for transaction calldata
and EIP-712 messages before the raw decoder/typed-data panel. Descriptor
resolution uses a local registry before the built-in fallbacks.

- The background loads the newest valid packaged or IndexedDB registry.
  A separate alarm checks for updates daily using a content ETag. Lookups
  never start downloads or send contract details to the registry service.
  Proxy discovery still uses configured RPC. See `CLEAR_SIGNING.md`.
- `lib/clearSigning/builtinDescriptors.ts` is the local descriptor registry.
  It contains generic selector descriptors (ERC-20 transfer/approve, Safe
  MultiSend) and address-bound custom descriptors (GNS NameNFT,
  SubdomainRegistrar, HumanRegistrar, Multicall3). Address-bound descriptors
  must match both chain ID and deployed contract address before rendering.
- `getBuiltinCalldataDescriptor()` is the single local fallback used by the UI
  and by history snapshots. Add future custom local clear-signing coverage
  there so confirmation screens, nested calls, and Activity metadata stay in
  sync.
- GNS descriptors render `tokenId` / `parentId` fields with the custom
  `gweiName` value format. `ClearSigningView` resolves those IDs through
  `NameNFT.getFullName(tokenId)` and displays the `.gwei` domain, falling back
  to a compact token ID only if the name cannot be resolved.
- GNS `setContenthash` renders the `hash` bytes as a `Website` field using the
  custom `contentHash` value format. The pure formatter in
  `lib/clearSigning/contentHashFormat.ts` decodes EIP-1577 contenthash bytes
  into URI-style text such as `ipfs://...` or `ipns://...`, falling back to raw
  bytes if a malformed or future codec cannot be decoded.
- `isGenericBuiltinCalldataCall()` is intentionally narrower than
  `getBuiltinCalldataDescriptor()`: it only identifies selector-generic calls
  for batch UI de-duplication. Custom address-bound descriptors are not treated
  as generic, which prevents selector collisions like ERC-721
  `approve(address,uint256)` being displayed as an ERC-20 allowance.
- `chrome/clearSignedMetaSnapshot.ts` is the stable facade over the snapshot
  builders and fire-and-forget history attachment in `chrome/clearSigning/`.
  Approve, transfer, native-send, and ERC-7730 metadata retain that priority.
  Asset snapshot builders persist `tokenDecimals` alongside the formatted
  amount so compact Activity formatting never has to infer ERC-20 precision.
  If the local registry misses or has no matching format, the ERC-7730 builder
  falls back to built-in descriptors before recording `clearSignedMeta`; builder
  or history-write failures remain optional and never delay transaction flow.

### CoW order clear signing

`lib/clearSigning/cowOrder.ts` owns presentation-only recognition for the reviewed
Base CoW settlement deployment. Canonical domain/hash, request chain, exact
Order schema and bounded order semantics must all match before the existing
clear-signing field renderer pairs amounts with tokens, resolves zero receiver,
and formats expiry. The local profile takes precedence for CoW-looking orders;
remote descriptors cannot bypass the guard. Failure preserves generic typed-data
review. Signed payloads, permissions, password policies and all signer dispatch/
release gates remain unchanged. See `CLEAR_SIGNING.md` for supported order
variants, profile scope and QA; other chains currently retain the raw fallback.

### Typed Data Display

EIP-712 typed data signatures show structured display:

- **Primary content**: primary type plus recursive message fields for nested
  objects/arrays
- **Address tools**: eth.sh labels use the shared transaction-style
  `LabeledAddressPopover`; unlabeled addresses use shared copy/explorer actions
- **Advanced details**: domain, types, exact raw typed data, and EIP-712 hashes
- `personal_sign` shows safe decoded text first; invalid UTF-8, control-heavy,
  `eth_sign`, and otherwise unreadable payloads display a warning and keep exact
  bytes in Advanced details

### ERC-7710 / ERC-7715 Delegated Permissions

Raw ERC-7710 delegation typed data is not a dapp signing surface.
`eip712Validator.ts` rejects external `eth_signTypedData_v3` /
`eth_signTypedData_v4` requests whose primary type and fields match the
Delegation Framework `Delegation` schema, and `txHandlers.ts` repeats the check
at confirm time for persisted legacy requests.

Dapps must use ERC-7715 provider methods:

- `wallet_getSupportedExecutionPermissions`: returns WalletChan's fixed
  supported permission types and chain IDs that have a known default 7702
  DeleGator deployment.
- `wallet_getGrantedExecutionPermissions`: returns active, non-expired grants
  scoped to the requesting origin, active account, and chain.
- `wallet_requestExecutionPermissions`: is routed through
  `erc7715PermissionHandlers.ts`. It runs preflight in
  the stable `erc7715/preflight.ts` facade: local signer account only, valid ERC-7715
  request shape, fixed permission/rule allowlist from
  the stable `erc7715/registry.ts` facade, `from` matching the active account, supported
  chain, configured RPC URL, and live `eth_getCode(activeEOA)` showing
  WalletChan's default Stateless DeleGator. If preflight passes, the request is
  stored in `pendingErc7715PermissionRequests`, shown in
  `Erc7715PermissionConfirmation.tsx`, and resolved after user approval or
  rejection. Permission prompts have no age-based timeout. Final approval,
  rejection, or explicit authorization/session invalidation results are written to
  `erc7715PermissionResult:{id}` so injected and WalletConnect callers do not
  depend on a long-lived MV3 `sendMessage` response channel.

While a `wallet_requestExecutionPermissions` request is in progress,
WalletChan blocks additional external dapp requests with the same
standard in-process error. The injected provider holds an inpage lock so
locally answered methods like `eth_chainId` cannot bypass the block, and the
background router enforces the same lock for injected transaction, signature,
batch, RPC proxy, capabilities/status, watch-asset, add-chain, and execution
permission requests. The lock is also derived from all valid pending
`pendingErc7715PermissionRequests`, so it survives MV3 service-worker restarts;
until that storage-backed state is loaded, external provider RPCs fail closed.
The enqueue path synchronizes the derived storage lock from the saved pending
request list before releasing the temporary in-memory lock, avoiding an
enqueue-to-storage-change window where another external request could slip in.
The WalletConnect router also checks `erc7715/requestLock.ts` before
processing session requests.

Current permission vocabulary is deliberately narrow:

- `native-token-allowance`: `data.allowanceAmount`, optional
  `data.startTime`
- `native-token-periodic`: `data.periodAmount`, `data.periodDuration`,
  optional `data.startTime`
- `native-token-stream`: optional `data.initialAmount`, optional
  `data.maxAmount`, `data.amountPerSecond`, optional `data.startTime`
- `erc20-token-allowance`: `data.tokenAddress`, `data.allowanceAmount`,
  optional `data.startTime`
- `erc20-token-periodic`: `data.tokenAddress`, `data.periodAmount`,
  `data.periodDuration`, optional `data.startTime`
- `erc20-token-stream`: `data.tokenAddress`, optional `data.initialAmount`,
  optional `data.maxAmount`, `data.amountPerSecond`, optional
  `data.startTime`
- `token-approval-revocation`: boolean revocation primitives
  `erc20Approve`, `erc721Approve`, `erc721SetApprovalForAll`,
  `permit2Approve`, `permit2Lockdown`, and `permit2InvalidateNonces`. The
  `permit2InvalidateNonces` flag must currently be `false`; WalletChan rejects
  broad Permit2 nonce invalidation until a later phase can scope it to exact
  token/spender pairs.

The registry rejects unknown fields, `MAX_UINT256` / zero amounts for
non-stream allowances, periodic durations over ten years, malformed token
addresses, duplicate/expired `expiry` rules, and start times that are not
before expiry. All stream grants require an expiry. This keeps the exposure
time-bounded and prevents the DeleGator stream enforcers from later reverting
because their elapsed-time multiplication happens before the max-amount clamp.
EVM addresses are accepted in any valid `0x` 20-byte hex capitalization and
normalized to EIP-55 checksum form before storage, display, caveat terms, and
responses. Omitted `startTime` values follow WalletChan's Advanced Permissions
behavior and are normalized to the preflight timestamp.
Token approval revocation requires at least one revocation primitive and an
expiry, and broad Permit2 nonce invalidation is rejected because it can cancel
unrelated pending Permit2 signatures without token/spender pinning. If any
enabled Permit2 primitive is requested, preflight requires a WalletChan built-in
chain and live code at canonical Permit2
`0x000000000022D473030F116dDEE9F6B43aC78BA3` on the configured RPC.
The field names follow the Delegation Framework permission payloads so later caveat
construction and UI work can line up with the same semantics.
`permission.justification` is accepted as optional display-only metadata
(WalletChan also tolerates legacy `permission.data.justification` and
normalizes it out of `data`). It is bounded, shown to the user, persisted with
the request/response, and never used as a caveat input.

`erc7715/caveats.ts` is the stable local facade for the phase-one
permission-to-caveat mapping. Canonical addresses/types live in
`caveatDefinitions.ts`, fixed-width terms in `caveatEncoding.ts`, and the
permission switch in `caveatBuilder.ts`.
It uses the deployed DeleGator v1.3.0 `DelegationManager`, `ROOT_AUTHORITY`,
`TimestampEnforcer`, `ExactCalldataEnforcer`, `ValueLteEnforcer`,
`NativeTokenPeriodTransferEnforcer`, `NativeTokenStreamingEnforcer`,
`ERC20PeriodTransferEnforcer`, `ERC20StreamingEnforcer`,
`ApprovalRevocationEnforcer`, and `NonceEnforcer` constants and encodes terms
with the same fixed-width layouts as the installed delegation-core package.
Native-token permissions always include `ExactCalldataEnforcer(0x)` because the
native enforcers constrain `value` but not target/calldata. ERC-20 permissions
always include `ValueLteEnforcer(0)` because the ERC-20 enforcers constrain
token transfers but should not allow native value. Standard grants include a
`NonceEnforcer` term read from `currentNonce(DelegationManager, delegator)` at
preflight/confirmation so nonce invalidation can revoke them. Allowance grants
use the relevant periodic enforcer with `periodDuration = uint256.max`, which
matches the current Delegation Framework permission decoder shape. Timestamp caveats
are expiry-only for the current ERC-7715 vocabulary; start time is enforced by
the period/stream enforcer terms. Token approval revocation terms are the
DeleGator one-byte bitmask, also paired with `NonceEnforcer`.
On approval, `erc7715/delegationSigning.ts` constructs the ERC-7710 typed data
internally with `delegator = active account`, `delegate = request.to`,
`authority = ROOT_AUTHORITY`, canonical `DelegationManager`, and only the
WalletChan-derived caveats. The EIP-712 `Caveat` type intentionally contains
only `enforcer` and `terms`; `args` are not signed by ERC-7710 and are added
only to the ABI-encoded signed delegation context. The local private-key/seed
signer signs that typed data after confirmation, the signed delegation chain is
ABI-encoded as the ERC-7715 `context`, and `dependencies` is currently `[]`
because the EOA must already be EIP-7702-authorized to WalletChan's default
delegate. Grant records are stored in `erc7715PermissionGrants` with the
original request, returned response, signed delegation, typed data, caveats,
expiry, and context hash.
Dapps cannot submit arbitrary enforcer addresses through the ERC-7715 path.

Because the returned ERC-7710 context is reusable authority rather than a
one-time signature, approval is master-session-only. Password and biometric
master sessions are accepted (including signing-compatible V1 passkeys and V2
purpose-separated records); agent sessions are rejected even when the prompt
was originally queued under a master session. `delegation/authorityPolicy.ts`
(re-exported by the stable `delegatedAuthorityPolicy.ts` facade)
captures the auth epoch before key recovery/signing, and the grant storage
helper re-checks the epoch plus live master type synchronously at one atomic
storage commit that writes the grant, removes the pending prompt, and publishes
the success result. That commit is the capability-issuance linearization point,
so timed expiry, manual lock, or a master-to-agent transition cannot publish
after master authority is lost; post-commit cleanup cannot report a false
failure or leave a retryable prompt that issues a duplicate grant.

Account Settings includes a delegated-permissions management section for
private-key and seed-phrase accounts. It lists active, non-expired grants for
the selected account grouped by requesting origin, displays the chain,
permission type, delegate, token, amount/frequency, and expiry, and exposes an
onchain revoke action. Active grant reads call `eth_getCode(account)`,
`disabledDelegations(hash)`, and any stored `NonceEnforcer` term over the
configured chain RPC. If the EOA is no longer delegated to WalletChan's default
DeleGator, the delegation hash is disabled, or the stored nonce no longer
matches the current nonce, WalletChan marks the grant revoked before returning
results to Account Settings or `wallet_getGrantedExecutionPermissions`. If the
RPC cannot verify onchain delegate/disabled/nonce state, active grant reads and
onchain revoke initiation fail closed instead of returning an unverified grant
as active.
`initiateErc7715PermissionRevoke`
validates account/grant ownership, checks the stored delegation manager, encodes
the `disableDelegation((...))` call for the signed ERC-7710 delegation,
checks `disabledDelegations(hash)` through the onchain revoke path, and queues
a normal WalletChan transaction to the canonical `DelegationManager` only when
the delegation is not already disabled and no revoke tx for that grant is
already pending. The receipt poller marks the grant
`status: "revoked"` only after that tx succeeds. Queued revoke transactions
carry `erc7715PermissionRevokeMeta` with display-safe grant details
(`grantId`, original origin, permission type, delegate, token/amount/frequency,
and expiry). `TransactionConfirmation.tsx` uses that snapshot to show a
dedicated human-readable "Revoke delegated permission" summary and keeps the
generic calldata decoder collapsed for audit access instead of making
`disableDelegation((...))` the primary review surface. `TxDetailModal.tsx`
reuses the same snapshot after submission so the Activity tab shows the
delegated-permission revoke summary above the raw transaction details.

The confirmation UI composes the same Warm Midnight request primitives as
transaction, batch, and signature review. The screen uses shared top queue
navigation and Reject all, centered `RequestIdentity`, a plain-language summary
of the reusable authority, one chain-qualified permission-limits section,
delegate and site-justification rows, scroll-aware Advanced details, and the
same compact `Signing with` sticky footer with secondary Reject and amber Grant
permission actions. Origin, account, and chain are each shown once. Shared
`LabeledAddressPopover` tools own delegate, token, manager, and enforcer copy /
explorer actions. Request type, manager, WalletChan-derived caveats and terms,
and exact raw request JSON remain behind Advanced details.
`Erc7715PermissionConfirmation/Erc7715PermissionEditableControls.tsx`
lets users adjust supported permission terms before approval only when
`permission.isAdjustmentAllowed === true`. Locked requests keep amount,
frequency, start time, stream caps, and identity fields immutable. To match
WalletChan Advanced Permissions behavior, users may still add, remove, extend, or
shorten expiry on non-stream grants; stream expiry remains required and guarded
with the streaming terms because it changes total exposure. Adjustable requests
can set any positive bounded amount, change periodic frequency, move start time
later, and move an already-past start time earlier within the past. For token
approval revocation, the revocation method flags are immutable and the user can
only adjust the required expiry. Background confirmation
re-validates the edited ERC-7715 request with
`erc7715/preflight.ts`, checks it with
`lib/erc7715PermissionEditing.ts`, recomputes caveats from the edited request,
and signs only that recomputed delegation. Raw delegation/caveat details live
behind an advanced accordion for auditability. ERC-20 token amounts are not
formatted or signable with guessed decimals: if metadata lookup cannot verify a
token's decimals, the UI shows the token address and blocks amount editing /
approval until metadata is verified. The renderer feature domain is documented
in `components/Erc7715PermissionConfirmation/README.md`; root imports remain
policy-free compatibility facades.

Injected-provider calls bridge through `i_walletExecutionPermissions` in
`provider/inpage/executionPermissionAdapter.ts` and
`provider/contentBridge/executionPermissionRoute.ts`. The background route resolves the sender tab's
selected account with `getTabAccount(tabId)` before preflight/listing so an
omitted ERC-7715 `from` is scoped to the same account the dapp sees, not a
mutable global popup account. For `wallet_requestExecutionPermissions`,
the content bridge creates the pending permission id, sends it to background, and waits
on `erc7715PermissionResult:{id}` just like tx/signature result keys. The
inpage provider also rejects a second concurrent permission request immediately
with `-32002`.

WalletConnect requests use the same handler from
`walletConnect/requestRouter.ts` after session method allowlisting in
`walletConnect/sessionPolicy.ts`; the WalletConnect adapter resolves the account from
the session-authorized account set before preflight/listing so permission grants
cannot drift to the popup's currently active account. WalletConnect
`wallet_requestExecutionPermissions` requests are stored in
`walletConnectPendingRequests` with kind `erc7715Permission` and completed when
`erc7715PermissionResult:{id}` is written, so service-worker restarts do not
orphan the dapp response. The result is committed to the WalletConnect terminal
outbox before relay delivery, and the original `(topic, requestId)` claim means
a replay cannot produce a second permission grant/signature. WalletConnect grants are stored under
`walletconnect:<topic>` instead of peer-supplied URLs; peer metadata is
display-only (`senderOrigin` / favicon) because WalletConnect metadata is
self-reported.

ERC-7715 `redeemDelegations(bytes[],bytes32[],bytes[])` transactions use a
decoded asset-change preview in `txSimulation.ts` instead of the normal
bytecode-injection simulator. DelegationManager redemption can depend on the
delegator EOA's EIP-7702 smart-account code, and injecting `TxSimulator`
bytecode at that same address can create false simulated reverts. WalletChan
therefore decodes only supported single-default and batch-default executions,
nets direct native sends plus canonical `ERC20.transfer(address,uint256)` sends
against the delegator encoded in the permission context, and shows those through
the same token metadata/logo/USD enrichment pipeline as simulated transfers. Any
unsupported mode, non-zero outer DelegationManager tx value, self-transfer with
non-zero value/amount, or arbitrary calldata remains "simulation unavailable"
rather than showing a partial preview.

### Contract creation previews

Single requests without a destination use the injected TxSimulator for
positive nonces. Nonce zero uses a top-level creation call and delegates
the init code in the created account, preserving the actual transaction origin.
Both inherit the storage-free `NftEnumeration.sol` logic for ERC-721 Enumerable,
counter-based ownership checks, deduplication and post-state URI capture.
Recompile both embedded artifacts when the shared implementation changes.
The UI remounts the preview for each reviewed nonce. The background
uses the pending nonce when none was supplied. The predicted CREATE address is
always probed, even without an access list. Constructor token metadata stays
local to that result. A failed CREATE is a simulated revert. An inconsistent
address or RPC failure makes the preview unavailable. See
[Asset changes](../ASSET_CHANGES_SIMULATION.md) for nonce-zero execution details.

### Tenderly Simulation

Transaction confirmation includes a "Simulate on Tenderly" button:

- Opens `https://dashboard.tenderly.co/simulator/new` with pre-filled tx params
- No API key needed (URL-based simulation)
- Skipped for contract deployments (no `to` address)
