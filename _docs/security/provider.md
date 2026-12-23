# Provider ingress and browser permissions

## Content Script Message Filtering

Injected account discovery is origin-gated. `eth_accounts` returns an empty
array unless `dappPermissions` contains the exact canonical origin attested by
Chrome's `MessageSender`. The first top-level `eth_requestAccounts` call creates
a persisted confirmation request; background ignores page-claimed origins,
rejects subframe requests, and stores title/favicon only as hostile display
metadata. The worker resolves the origin’s ordered account IDs against wallet
records. Selecting an approved account moves it first. Other wallet selections
leave the site unchanged. Matching tabs re-read the approved addresses before
emitting `accountsChanged`. Revocation emits `accountsChanged([])`.
The getter-only legacy `window.ethereum.selectedAddress` compatibility field
is derived from that same origin-scoped state and returns `null` for the
unconnected sentinel, malformed values, empty account results, and revocation;
it never reads or exposes the global active-account fallback directly.
Account removal performs that exact-origin revocation before deleting any
account listed in a grant, including grants for closed tabs. Since the permission grant is origin-wide,
all open tabs at the affected origin are disconnected; no connected tab is
silently assigned or shown the wallet's next global fallback account. Pending
connection prompts tied to the removed account are terminalized with `4100`,
and connection approval shares the same account-binding lock as removal so it
cannot recreate the grant on the other side of deletion.

The same isolated-world content script may add an extension-origin iframe to a
top-frame `/tx/<hash>` page only after the public URL matches a configured
explorer. The frame receives only that public page URL plus a random
resize-channel token. The exact iframe asks the background to relay only a
bounded height or dismiss action; the top-frame content script accepts that
event only for its active random token. RPC transaction and descriptor data
stay inside the extension iframe and are not forwarded into page-world
JavaScript.

### Inpage-to-Background Messages (via provider/contentBridge)

Only the message types frozen in
`provider/contentBridge/messagePolicy.ts` are accepted from the webpage by the
thin `inject.ts` entrypoint:

| Inpage Message Type       | Background Message / Effect                                      | Purpose |
| ------------------------- | ---------------------------------------------------------------- | ------- |
| `i_sendTransaction`       | `sendTransaction`                                                | Transaction request (`from`, `to`, `data`, `value`, `chainId`) |
| `i_signatureRequest`      | `signatureRequest`                                               | Signature request (`method`, `params`, `chainId`) |
| `i_rpcRequest`            | `rpcRequest`                                                     | Allowlisted public read/simulation RPC call through the extension-selected RPC URL |
| `i_switchEthereumChain`   | Updates tab chain state; may send `dappChainSwitchNotification`  | Chain switch request (`chainId`) |
| `i_addEthereumChain`      | `addEthereumChain`                                               | User-confirmed chain add/switch request |
| `i_watchAsset`            | `watchAsset`                                                     | User-confirmed `wallet_watchAsset` request |
| `i_walletGetCapabilities` | `walletGetCapabilities`                                          | ERC-5792 capability query |
| `i_walletSendCalls`       | `walletSendCalls`                                                | ERC-5792 batch request |
| `i_walletGetCallsStatus`  | `walletGetCallsStatus`                                           | ERC-5792 bundle status query |
| `i_walletShowCallsStatus` | `walletShowCallsStatus`                                          | Opens WalletChan status UI for a bundle |
| `i_walletExecutionPermissions` | `walletExecutionPermissions`                                | ERC-7715 delegated-permission discovery, active-grant listing, and user-confirmed request route |

**Source validation**: `contentBridge/messagePolicy.ts` checks
`e.source === window` before dispatch.

For approval-bearing messages only, `contentBridge/requestSurface.ts` may also
send `openProviderRequestSidePanel` synchronously while the original user
activation is live. The effect is presentation-only: the background route
opens the sender tab's side panel and returns no wallet data. It runs only when
the cached non-secret `sidePanelMode` preference is enabled (missing means the
fresh-install default), the browser is not marked as Arc, and the request is an
unconnected `eth_requestAccounts` call, single transaction, ERC-5792 batch,
signature, or
`wallet_requestExecutionPermissions`. `provider/messageValidation.ts` bounds
the route to those exact request-family tags; ERC-7715 discovery/read methods
do not open an approval surface. Non-interactive `eth_accounts` reads and
already-connected account requests also do not open one. The content bridge
first runs the same bounded
provider-envelope validation synchronously against its cached, non-secret
connected-origin state, account address/type, and attested chain. Requests with
invalid payloads, disconnected origins, wrong/stale chains, unsupported batch
versions, ineligible permission account types, or signer/`from` mismatches
never send the early-open message. Typed-data signatures additionally pass the
same bounded EIP-712 schema, raw ERC-7710 delegation, and domain-chain checks
that run before background persistence. ERC-5792 also mirrors wallet/chain,
caller-binding, and unsafe self-recursion checks; ERC-7715 mirrors its
request-only account, chain, address, permission-data, and rule validation
before network eligibility. These checks only suppress presentation for
already-invalid input; the service
worker repeats authorization, account binding, and schema checks as the
authoritative acceptance boundary. Before opening, the service worker records a
ten-second, window-bound hint containing only that request-family tag. Only an
exact trusted WalletChan UI document can consume it through
`getProviderRequestSurfaceHint`; the route returns no request payload, origin,
account, permission terms, or secret. The one-shot hint lives only in service
worker memory and is used solely to keep a cold renderer on its loading screen
until the already-authorized pending-request repository contains the matching
review record. Successful persistence clears any hint the cold renderer did
not already consume.

After a supported `i_switchEthereumChain` request actually changes the tab's
chain, `inject.ts` sends the background-only `dappChainSwitchNotification`
message. That message carries only `chainId`/`chainName`; the background worker
resolves chain metadata from trusted storage, derives the dapp label from the
Chrome sender, rate-limits repeats per tab/origin/chain, and creates a browser
notification. It does not expose secrets or account data.

**Dapp RPC fast path**: `dapp/rpcForwarding.ts` runs entirely in the inpage
script and does not add any new content-script or background message type. It
observes page `fetch` calls to discover HTTP(S) JSON-RPC URLs, validates them
with `eth_chainId`, and forwards only a narrow allowlist of dapp-originated
read methods. Critical wallet data and operations (`wallet_*`, account/chain
state, signing, transaction submission, raw tx broadcast, gas estimation,
nonces, `eth_getCode`/delegation reads, stateful filters, and WalletChan's own
confirmation/simulation flows) must stay on extension-controlled RPC paths.

### Background-to-Content-Script Messages

Wallet selection metadata stays in the isolated world. The page receives only
the site’s approved addresses and public chain state.

| Message Type | Data Sent                                    |
| ------------ | -------------------------------------------- |
| `setAddress` | address, displayAddress                      |
| `setChainId` | chainId                                      |
| `setAccount` | address, displayAddress, accountId, accountType |
| `dappAccountsChanged` | Refresh signal only. The worker checks the sender origin on the subsequent read. |
| `dappPermissionRevoked` | Reset signal only |
| `getInfo` | Internal request for bridge state |
| `EXPLORER_TRANSACTION_FRAME_EVENT` | Random token plus bounded height or dismiss action; no transaction or wallet data |

**Rule**: Never send secrets (passwords, API keys, private keys) to content scripts. Any new background-to-content-script message type must be reviewed for data sensitivity.

**Whitelist enforcement**: `contentBridge/runtimeForwarding.ts` only exposes the
address, account, chain, and explicit permission-revocation events declared in
`messagePolicy.ts`; `getInfo` responds only to the requesting content-script
runtime channel. All other background broadcasts (e.g., `newPendingTxRequest`,
`accountsUpdated`, `txHistoryUpdated`) are **not** forwarded. Configured RPC
URLs are stripped from chain events. This prevents malicious dapps from
eavesdropping on wallet activity across other tabs.

### Sender Verification for Secret-Returning Handlers

Handlers that return secrets or generate sensitive material verify that the sender is a trusted WalletChan UI document (popup, sidepanel, full-screen UI, or onboarding) and not a content script or web-accessible ENS document:

| Handler            | Check                     |
| ------------------ | ------------------------- |
| `getCachedApiKey`  | `isTrustedWalletUiSender(sender)` |
| `revealPrivateKey` | `isTrustedWalletUiSender(sender)` |
| `revealSeedPhrase` | `isTrustedWalletUiSender(sender)` |
| `generateMnemonic` | `isTrustedWalletUiSender(sender)` |

`isTrustedWalletUiSender()` compares the exact extension scheme, host, and
pathname, and rejects non-top-level frames. Prefix checks are insufficient
because WalletChan intentionally exposes several ENS browsing pages as web
accessible resources.

---

## Manifest Security Surface

| Setting                    | Value                                                        | Security Note                                                                  |
| -------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `manifest_version`         | 3                                                            | MV3 enforces CSP, no `eval()`, no remote code                                  |
| `permissions`              | `activeTab`, `alarms`, `favicon`, `storage`, `sidePanel`, `notifications`, `offscreen`, `tabs`, `declarativeNetRequestWithHostAccess`, `unlimitedStorage` | No `webRequest`, no `debugger`, and no `scripting`; `alarms` wakes scheduled public reputation refreshes, pending Shield compliance refreshes and Safe synchronization only for bounded lifecycle work. Chromium offscreen documents isolate Ledger WebHID and the bounded packaged privacy proof worker; Firefox omits unsupported offscreen use. `favicon` reads Chrome's processed local icon cache for HTTP(S) dapp, gateway and provider pages; `unlimitedStorage` protects wallet-critical writes from optional cache growth. |
| `host_permissions`         | `https://*/*`, `http://*/*`                                  | Broad, needed for content-script coverage and configured RPCs; egress is method/URL/origin/redirect/timeout/size/concurrency bounded |
| `content_scripts.matches`  | Wallet provider on all URLs | Wallet must inject on all pages for dapp detection. Trezor Connect 10 has no WalletChan content-script relay. |
| `externally_connectable`   | `https://suite.trezor.io/*` | Only the patched Connect 10 reply channel accepts external messages; it requires the active top-level Suite approval tab and grants no WalletChan UI/provider authority                           |
| `web_accessible_resources` | Provider `inpage.js`; three packaged brand images; four exact ENS browsing HTML entrypoints in the Chrome manifest | The provider/assets are page-facing by design. ENS HTML is untrusted extension UI, exposes no JS bundle through WAR, and is authorized only for its exact message/page combinations; `isTrustedWalletUiSender()` never treats it as popup/onboarding UI. The Firefox manifest exposes only the provider/assets group. |
| `content_security_policy`  | `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; worker-src 'self'; frame-src 'self'` | Allows only packaged extension scripts/workers plus WebAssembly compilation; no inline script, `eval()`, Blob worker, or remote extension code |

The privacy prover offscreen page and its generated worker bundle are packaged extension
resources and are not web accessible. Every offscreen page URL carries a fresh
random request nonce, and its one-shot message is accepted only from the exact
background service-worker URL with that nonce. The worker accepts one
fixed self-test action, has a two-minute hard deadline, and is terminated after
every result or failure. It returns no proofs or public signals to the UI.
Real proof requests may retry once with a newly created offscreen document.
This boundary is side-effect-free: no RPC, signing, transaction, or persisted
operation effect occurs until a locally verified proof has returned.
Prover debugging is restricted to fixed stage/action/attempt/failure-code
console entries. Proof inputs and results, public account/deposit fields,
addresses, amounts, labels, commitments, nullifiers, and secrets are forbidden
from diagnostic output.

The hardware `offscreen.html` is packaged and not web accessible. It is used
only by Ledger WebHID; its listener accepts only the exact extension ID and
`/static/js/background.js` sender with no tab, query, or fragment.

Trezor Connect 10 runs in the service worker through exact-pinned
`@trezor/connect-web@10.0.1`, `env: "webextension"`, `coreMode: "auto"`, and
`debug: false`. Suite Desktop's loopback WebSocket (`127.0.0.1:21335/connect-ws`)
or the visible official Suite Web approval owns device transport, PIN and
passphrase interaction. The manifest permits external messages only from
`https://suite.trezor.io/*`; a pinned `connect-common` dependency patch binds
replies to the current top-frame `/web/connect-popup` tab, exact sender origin,
and bounded message size, and verifies the tab's URL before appending a
request. The standard SDK UUID/channel correlation still applies. This SDK
listener cannot invoke WalletChan's internal wallet-UI or provider routes.
The generic foreground-proxy package, old content-script relay, local USB
wrapper and relay-port exception are absent.

`trezor/connectClient.ts` serializes operations, applies opaque IDs, matching
cancellation, 90-second discovery and ten-minute signing deadlines. Cancellation
rejects promptly but retains the slot until upstream settles and discards late
results. Adapter abort checks prevent subsequent SDK calls. Discovery/scanning
rebinds the canonical Ethereum identity, passes transient SDK device/instance/
wallet state to later calls and rejects changed bindings. Each signing operation
makes one SDK signing call at the stored path, without an address-export
preflight or cached Suite session. Suite selects the wallet; exact local
transaction/message/typed-data recovery to the pinned account is the mandatory
wrong-wallet rejection boundary before broadcast or signature publication.
A wrong wallet can reach device approval but its result cannot be released by
WalletChan. No transport/session
identifier is persisted or sent to the renderer. Existing final request and
recovered-signer authority checks remain mandatory. See
[`TREZOR_DEPENDENCY_REVIEW.md`](../TREZOR_DEPENDENCY_REVIEW.md) for package,
license, endpoint, patch and bundle review. Suite is an upstream trust boundary:
its own releases/privacy settings are outside WalletChan's bundled SDK pin.

The production background build applies syntax-only Terser compaction with
`compress: false` and `mangle: false` before its 4.75 MiB background bundle budget.
This removes comments and whitespace without optimizer or identifier-mangling
semantics. Release scripts delete the exact same-version archive before
invoking `zip -r`, so a prior archive cannot retain stale hashed chunks.
Firefox also removes the entire Trezor vendor subtree before its final marker
scan and file-for-file archive comparison.

The six Privacy Pools circuit files are packaged extension resources but are
not listed in `web_accessible_resources`. The build verifies their pinned sizes
and SHA-256 digests before packaging; the Chrome-only protocol loader accepts
only the extension origin and repeats both checks before returning bytes. No
runtime CDN or alternate artifact URL is permitted.

---
