# RPC, messaging and request surfaces

## RPC Proxy (CSP Bypass)

Many dapps have strict Content Security Policy that blocks connections to RPC endpoints. The inpage script runs in the page's context and is subject to these restrictions.

**Solution**: Proxy RPC calls through the background worker, with a narrow
page-local fast path for non-critical dapp reads.

The inpage bootstrap (`provider/inpage/bootstrap.ts`) installs the
`dapp/rpcForwarding.ts` `window.fetch` observer in
the page context and records HTTP(S) URLs whose request bodies look like
JSON-RPC. `dapp/rpcForwarding.ts` validates each discovered URL with
`eth_chainId` and may forward only allowlisted dapp-originated read methods to
the matching dapp RPC. Forwarded calls have a 3s timeout and fall back to the
normal background proxy on any error.

The dapp RPC fast path is intentionally not used for WalletChan-critical data:
account/chain state, signing, transaction submission, raw tx broadcast, gas
estimation, nonce reads, `eth_getCode`/delegation reads, stateful filter
lifecycle methods, `wallet_*`, and all internal confirmation/simulation/receipt
logic continue through extension-controlled RPCs.

```
Inpage                    Content Script              Background
   │                           │                          │
   │ i_rpcRequest              │                          │
   │ {rpcUrl, method, params}  │                          │
   ├──────────────────────────►│                          │
   │                           │ rpcRequest               │
   │                           ├─────────────────────────►│
   │                           │                          │ fetch(rpcUrl)
   │                           │                          │
   │                           │ {result}                 │
   │                           │◄─────────────────────────┤
   │ rpcResponse               │                          │
   │◄──────────────────────────┤                          │
```

The background worker is not subject to page CSP.
`network/safeRpcForwarding.ts`
accepts only extension-configured RPC URLs and a public read/simulation method
allowlist. It rejects URL credentials and redirects, and uses
`privateNetworkPolicy.ts` to block public sites from loopback/private IPv4,
IPv6, IPv4-mapped-IPv6, and reserved local-hostname targets. A private-origin
site may use a private configured RPC; loopback additionally requires a
loopback origin. Serialized requests are capped at 524,288 characters,
responses are streamed under 8,000,000 bytes, concurrency is capped at 16, and
each request has a 15-second timeout.

### Pending User-Review Request Storage

Transactions, signatures, ERC-5792 batches, cross-dapp batches, dapp
connections, add-chain prompts, watch-asset prompts, and ERC-7715 permission
requests are stored persistently in `chrome.storage.local`:

- Closing popup does NOT reject/cancel pending transactions
- Pending requests survive popup close, browser restart
- Extension badge shows count of pending requests
- User-review prompts do not auto-expire. Injected dapps wait without a local
  timer, persisted rows survive browser/service-worker restarts, and every
  Bankr/private-key/seed confirmation path ignores request age.
- WalletConnect transaction/signature/permission routing records also remain
  until the prompt resolves. Only short-lived pre-prompt intake claims and
  already-terminal relay response records retain bounded cleanup.
- A prompt remains pending until the user confirms/rejects it or an
  explicit authorization, WalletConnect-session, account, reset, or
  cancellation lifecycle terminalizes it.
- Save/remove writes are serialized with `storageLock.ts`.
- ERC-5792 batch intake may briefly persist a non-actionable
  `intakeStatus: "validating"` row after account/origin pinning. This lets a
  cold sidepanel render the real request before an atomic EIP-7702 RPC probe
  returns. The marker is removed only after the second pending authorization
  check, bundle-status write, durable reread, and final authorization check;
  every Bankr/private-key/seed confirmation path fails closed while it exists.
- `requests/pendingRequestResolution.ts` installs a synchronous, first-action-wins
  claim before any confirmation/rejection work starts. Popup, side panel, and
  full-page surfaces therefore cannot concurrently confirm/reject the same
  transaction, signature, `wallet_sendCalls` bundle, dapp connection, or
  cross-dapp batch. The Bankr, private-key, seed-phrase, and legacy transaction
  routes share the same per-request claim namespace.
- Request editing/splitting uses the same claim. Moving a transaction or
  `wallet_sendCalls` bundle into the cross-dapp batch atomically claims both the
  source request and destination batch, preventing a direct confirmation from
  racing the move and submitting the call twice.
- Terminal handlers remove durable pending state before the claim is released;
  late actions treat a missing request as a tombstone and never overwrite its
  result. Fulfilled pre-effect failures (for example an invalid password) leave
  the request pending and release the claim for retry. Unexpected exceptions
  retain the claim fail-closed for the service-worker lifetime because a remote
  signer or RPC broadcast may already have accepted the operation.
- The older `processingTxIds` / `processingBundleIds` guards remain as
  defense-in-depth for background processing, but they are not the atomic
  resolution boundary.
- Async transaction and batch handlers install a short-lived effect lease
  before returning to the router. The lease keeps rejection and wallet
  reset excluded after durable pending state is consumed and until the
  background signer/submission path reaches its final authorization check.
  Signature handlers remain awaited by the router and also hold an explicit
  lease across local or Bankr signing. Local transaction preparation invokes
  its final account + transport authorization from an after-sign,
  before-broadcast hook. Effect guards release for failures proven to occur
  before publication. Once raw bytes cross the RPC boundary, a lost response
  is committed as a durable pending `broadcastUncertain` hash rather than a
  retryable failure.
- `resetExtension` owns a global resolution barrier before its first password
  or storage await. Reset fails visibly while any confirm/reject/expiry/grant or
  background effect lease is active; a resolving request likewise cannot start
  while reset owns the barrier. Extension-internal direct swap/bridge,
  sponsored-transfer, and atomic swap paths enter the same barrier even though
  they do not originate from a persisted dapp prompt. Fire-and-forget Bankr and
  EIP-7702 swap processors transfer the router claim to an effect lease before
  returning.
- Every externally sourced pending record carries either exact injected
  `{tabId, frameId, senderOrigin}` provenance, exact WalletConnect
  `{topic, requestId, method}` provenance, or an explicit `trustedInternal`
  marker written by the service worker. Legacy/partial external records fail
  closed at confirmation. Cross-dapp entries preserve this provenance when
  moved out of their original queue.
- Bankr transaction, signature, and ERC-5792 pending rows also carry a
  non-secret SHA-256 tag of the authenticated API-key ciphertext generation.
  ERC-5792 intake attaches this tag before its first authorization check and
  persists that same generation; the storage boundary rejects a pre-bound row
  if credential rotation made its tag stale instead of silently retargeting
  the reviewed request.
  Confirmation recomputes that tag at the last safe point; changing the global
  Bankr credential invalidates every older prompt instead of silently signing
  it through a different remote wallet. Pre-upgrade Bankr prompts without a
  tag fail closed. Cross-dapp entries copy the tag before their source row is
  removed. Bankr submit performs its harmless signature challenge first, then
  acquires the wallet-secret operation lock, revalidates pinned account plus
  transport/tag authority, and starts `/wallet/submit` synchronously before
  releasing that lock. A credential rotation during the challenge therefore
  cannot cross the irreversible boundary. Local and Bankr signature handlers
  likewise revalidate after signing and discard the capability if account,
  dapp/WalletConnect authority, or credential generation changed meanwhile.
- Cross-dapp confirmation revalidates each distinct source. It captures all
  injected revocation and WalletConnect termination epochs before async reads,
  then performs one synchronous collective commit immediately before submit.
  A source revoked while another source is still awaiting is removed and
  terminalized without broadcasting; unrelated source groups remain queued.
- User can review and confirm/reject at any time

#### Pending Requests List

When multiple transactions are pending:

- Shows all pending requests with **request numbers** (#1, #2, etc.)
- Displays: origin favicon, hostname, chain badge, timestamp, target address
- Click any request to view full details
- **Reject All** button at the bottom to reject all pending transactions

## Request Surface Positioning

When a dapp connection, transaction, batch, signature, or ERC-7715 permission request is
received, the background worker opens the configured surface. Sidepanel mode
uses the early user-activated route described above at every browser window
size. Popup mode uses a detached window positioned at the top-right of the
dapp's window, including when the user explicitly selected popup mode while
fullscreen.

**See**: `src/chrome/windowing/requestSurface.ts` for surface selection and
`windowing/popupGeometry.ts` / `popupWindow.ts` for placement, reuse, and
creation. `provider/contentBridge/requestSurface.ts` caches the non-secret
sidepanel preference and recognizes the five approval families;
`windowing/providerRequestSurface.ts` consumes the original request gesture,
owns the short-lived cold-renderer hint, and owns the fullscreen notification
fallback. `app/initialApprovalRequests.ts` gates initial routing on the hinted
queue without moving request payloads into the renderer. `extensionPopup.ts`
is an export-only compatibility facade.

**Multi-Monitor Support**:

- Uses `senderWindowId` from the message sender's tab to identify the correct window
- Falls back to `chrome.windows.getLastFocused()` if sender window not available
- Allows negative `left` coordinates for monitors positioned left of primary
- Clamps the fixed-size popup to the sender window's work area when that window
  is narrower or shorter than the preferred placement
- Popup appears on the same monitor as the dapp requesting the transaction

## Cancellation

Users can cancel in-progress transactions (PK/Seed Phrase accounts only):

1. **Local Abort**: `AbortController` aborts the in-flight RPC broadcast

**Bankr API accounts** cannot be cancelled — `/wallet/submit` is synchronous (tx is already broadcast onchain by the time the response returns). The cancel button is hidden in the UI for Bankr account transactions.

## Response Handling

The `/wallet/submit` API returns a structured response:

- `status: "success"` — transaction confirmed onchain, `transactionHash` contains the hash
- `status: "reverted"` — transaction confirmed but reverted, treated as failure
- `status: "pending"` — transaction submitted but not yet confirmed, treated as success
- `submitTransactionDirect()` normalizes `txHash` to `transactionHash`, requires a valid EVM transaction hash for every accepted status, and throws `BankrApiError` for missing/invalid `status`, `success !== true` on non-reverted responses, invalid JSON, or ambiguous pending bodies. This prevents Activity rows from being left pending without a pollable transaction hash.
- Bankr `/wallet/sign`, `/wallet/submit`, and job bodies are streamed under
  fixed byte ceilings and conservative deadlines. Signatures must be 65-byte
  EVM signatures, self-reported signer/type fields must match the request, and
  WalletChan recovers personal-sign/EIP-712 signatures locally before use.
  Submit responses must include the exact reviewed signer, chain ID, and valid
  transaction hash. A harmless signer challenge runs before the irreversible
  submit request; only the submit request flips the effect lease to ambiguous.
  Abort, timeout, oversized, or malformed post-submit responses retain the
  lease and tell the user the outcome is unknown and to check Activity before
  retrying. HTTP 408/409/425/429 and 5xx are also ambiguous; bounded,
  non-retryable 4xx validation/auth failures remain
  definite. Bankr requests reject redirects so the API key cannot follow a
  backend redirect to another origin. Chat prompt submission uses the same
  deadline/byte/error-text bounds and validates the returned job ID before
  polling.
  Disabled Agent API access is mapped to an actionable assistant error with
  `https://bankr.bot/api-keys` and instructions to enable Agent API access for
  the key used in WalletChan. Chat jobs with empty/whitespace replies, an
  explicit failure flag, or a result error never become successful messages.
  Empty replies suggest checking this permission without asserting it is
  disabled; unrelated API errors retain their own guidance.

## Message Types

### Inpage → Content Script (postMessage)

| Type                    | Description          |
| ----------------------- | -------------------- |
| `i_sendTransaction`     | Transaction request  |
| `i_signatureRequest`    | Signature request    |
| `i_rpcRequest`          | RPC call request     |
| `i_switchEthereumChain` | Chain switch request |
| `i_addEthereumChain`    | Add/switch chain request |
| `i_watchAsset`          | Watch asset request |
| `i_walletGetCapabilities` | ERC-5792 capability query |
| `i_walletSendCalls`     | ERC-5792 batch request |
| `i_walletGetCallsStatus` | ERC-5792 bundle status query |
| `i_walletShowCallsStatus` | ERC-5792 status UI request |
| `i_walletExecutionPermissions` | ERC-7715 delegated-permission methods |

### Content Script → Inpage (postMessage)

**SECURITY**: `inject.ts` only forwards whitelisted message types to the webpage. Background broadcast messages like `newPendingTxRequest`, `accountsUpdated`, `txHistoryUpdated` are NOT forwarded, preventing malicious dapps from eavesdropping on wallet activity.

| Type                       | Description                                          |
| -------------------------- | ---------------------------------------------------- |
| `sendTransactionResult`    | Transaction result                                   |
| `signatureRequestResult`   | Signature result (rejection or signature for PK)     |
| `rpcResponse`              | RPC call response                                    |
| `switchEthereumChain`      | Chain switch success (chainId, rpcUrl)               |
| `switchEthereumChainError` | Chain switch error (unsupported chain)               |
| `setAddress`               | Account changed (forwarded from background)          |
| `setChainId`               | Chain changed (forwarded from background)            |
| `accountsChanged`          | Emitted when address changes (for dApp notification) |
| `walletExecutionPermissionsResult` | ERC-7715 delegated-permission result or error |
| `EXPLORER_TRANSACTION_FRAME_EVENT` | Internal random-token-bound explorer iframe height/dismiss event; never forwarded to page world |

### Content Script → Background (chrome.runtime)

| Type                    | Description                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `openProviderRequestSidePanel` | Synchronously consume an active approval gesture to open the supported Chrome side panel for a dapp connection, single tx, batch tx, signature, or ERC-7715 permission review when sidepanel mode is enabled |
| `sendTransaction`       | Submit transaction. Fire-and-forget (no callback). Includes `txId` generated by content script. Result via storage (`txResult:{txId}`)  |
| `signatureRequest`      | Submit signature request. Fire-and-forget (no callback). Includes `sigId` generated by content script. Result via storage (`sigResult:{sigId}`) |
| `rpcRequest`            | Proxy an allowlisted public read/simulation RPC method through an extension-configured URL (15s timeout); signing, submission, debug/admin, and filter-lifecycle methods are rejected |
| `addEthereumChain`      | Queue a user-confirmed `wallet_addEthereumChain` request                                                          |
| `watchAsset`            | Queue a user-confirmed `wallet_watchAsset` request                                                                |
| `walletGetCapabilities` | ERC-5792 capability response path                                                                                 |
| `walletSendCalls`       | Queue ERC-5792 batch request. Includes `bundleId` generated by content script. Ack/result via storage keys.       |
| `walletGetCallsStatus`  | ERC-5792 bundle status response path                                                                              |
| `walletShowCallsStatus` | Opens/raises WalletChan status UI for an existing bundle                                                          |
| `walletExecutionPermissions` | ERC-7715 delegated-permission discovery, active-grant listing, and user-confirmed request route             |

### Popup → Background (chrome.runtime)

`background/messageAccessPolicy.ts` is the exhaustive audience declaration for
the main service-worker router: every route in `background/messagePipeline.ts` and every
declared delegated-router route is classified exactly once as `wallet-ui` or
`provider`. Popup/sidepanel/onboarding routes are accepted
only from the exact top-level extension documents recognized by
`trustedWalletUiSender.ts`; an unknown or wallet-UI route from a content script
fails closed. Provider-classified routes still pass through the effect-free
`provider/messageValidation.ts` dispatcher before dispatch. Its focused
transaction, signature, batch, metadata, identifier/URL, resource-limit, and
chain-boundary modules are shared directly with injected-provider and
WalletConnect callers; there are no root compatibility shims. ENS browsing and
the embedded explorer decoder's two public-metadata messages remain deliberate
pre-router exceptions with their own exact sender/page policies.

Provider rejection delivery is described by the pure mapping in
`background/providerRequestRejection.ts`, which fixes each provider method to its existing
storage result key/payload, direct response, or intentional no-write behavior.
This keeps the injected-provider transport auditable without loading the full
service worker. `getActiveAccount` remains provider-reachable only for provider
initialization address correction.

After the ENS, audience, provider-validation, and ERC-7715 gates, the main
listener delegates unlock, lock, passkey, password, agent-password,
session-status, and auto-lock messages to `background/authRouter.ts`.
That router returns an explicit `handled/keepChannelOpen` result, preserving
Chrome's synchronous versus asynchronous `sendResponse` contract while all
authentication, storage, and locking behavior stays in the existing services.

Wallet-wide Bankr credential reads and replacement are isolated in
`background/bankrCredentialRouter.ts`. Replacement still validates the account
row and proves the remote signer before entering the wallet-secret lock; inside
that lock it rechecks the prepared master-auth epoch, atomically commits the
account address plus encrypted credential, and only then publishes the prepared
credential to memory. Sync mirrors, mapped-tab updates, and the UI broadcast
remain best effort after that commit. Cached-key reads retain exact Wallet UI
sender checks, Never-session restoration, and the agent-session plaintext
block. The retired credential-only mutation remains an explicit no-op error for
stale popup builds.

The same post-validation boundary delegates fresh-wallet marker inspection,
credential initialization, completion, rollback, and the completion broadcast
to `background/onboardingRouter.ts`. WalletConnect identity retirement and
ephemeral avatar-cache invalidation are injected by
`background/composition/identityRoutes.ts`, keeping
build-environment and SDK state out of the testable transport module. The
non-secret account read/order/name/global-selection/tab-selection routes are
delegated separately to `background/accountStateRouter.ts`.
`background/accountManagementRouter.ts` owns the trusted-UI transport and
orchestration for the serialized legacy migration, master-gated Bankr,
view-only, private-key, and seed account/group mutations, centralized
private-key import recovery, and disconnect-before-delete removal. Storage locks,
credential preparation, auth epochs, sponsored-intent exclusion, dapp
revocation, and mutation handlers remain injected boundaries.
`background/secretManagementRouter.ts` separately owns direct trusted-sender
checks for mnemonic generation and secret reveal, pinned-account signature
confirmation with terminal-only result publication, and ERC-7715 confirm/reject
transport. Plaintext, signing, and delegated-authority policy remain in their
domain handlers.

ERC-5792 provider capability/send/status/show routes and trusted-UI batch
confirmation, rejection, edit, and split decisions are delegated to
`background/batchRequestRouter.ts`. Injected calls preserve the exact authorized
origin, tab/frame/window, favicon, and sender-tab account; provider responses
stay on their existing durable result keys. Every decision retains its
`batchTransaction` or `transaction` first-action claim before invoking Bankr,
local signer, edit, or split handlers. WalletConnect adapters continue to enter
the same batch domain with their session metadata rather than this injected
sender transport.

`background/delegationRouter.ts` forwards the trusted-UI EIP-7702
status/probe/set/revoke calls without moving authorization or transaction
preparation out of the delegation domain. `background/crossDappBatchRouter.ts`
retains the two-claim source-plus-active-batch lease for moving a transaction
or ERC-5792 bundle, and the single active-batch claim for edit/reject/confirm.
Password, gas-estimate, source fan-out, and conflict semantics are passed
unchanged to the injected handlers.

`background/settingsRouter.ts` handles only trusted Wallet UI network
registry mutations and popup/sidepanel display-mode messages. Network
normalization, RPC URL policy, and the `networksInfo` storage lock stay in the
`network/` validation/repository/mutation modules. Browser capability, display
mode, panel verification, and popup placement stay in `windowing/` behind the
export-only `sidepanelManager.ts` / `extensionPopup.ts` facades. Chrome
storage/action/window calls are isolated in `windowing/chromeAdapter.ts` and
injected into focused policies; `background/composition/identityRoutes.ts`
consumes only the stable public functions.
Provider-originated add-chain intake,
confirmation, rejection, and per-tab chain notifications remain in the main
provider-aware flow.

Dapp account exposure, durable connection intake, permission reads, connection
confirmation/rejection, and revocation are
delegated to `background/dappPermissionRouter.ts` only after the existing
audience and external-provider validation gates. The router passes the exact
Chrome sender into origin/tab-bound domain handlers; result persistence,
pending-request claims, popup/badge effects, and permission broadcasts remain
in those handlers. `background/walletConnectSessionRouter.ts` separately
forwards the four trusted-UI WalletConnect list/pair/disconnect/chain-selection
routes to injected SDK handlers, avoiding relay SDK initialization when the
router is imported in isolation.

Injected read-only RPC transport is delegated separately to
`background/providerRpcRouter.ts`. It forwards the exact Chrome sender into the
connected-dapp authorization boundary, uses only the returned canonical origin
for bounded safe-RPC forwarding, and publishes success or rejection on the
existing `rpcResult:{id}` durable channel. It intentionally does not hold a
Chrome response channel open.

Shared provider-ingress policy is split into audit-sized helpers without
changing the ordered `background/messagePipeline.ts`. `background/providerIngress.ts` owns
connected-origin resolution, durable provider rejection, and the ERC-7715
in-progress block. `background/signatureValidation.ts` owns method rejection,
bounded EIP-712 validation/sanitization, and exact sender-scope forwarding.
`background/chainSwitchNotification.ts` owns chain validation, the
portfolio-refresh signal that precedes notification cooldown, safe extension
icon resolution, and the existing per-tab/origin/chain cooldown.

Metadata prompts are split because the combined transport exceeds the 400-line
audit budget. `background/watchAssetRouter.ts` owns EIP-747 intake,
pending reads, and first-action-wins confirmation/rejection, including durable
provider results and custom-token/unhide commits. `background/chainPromptRouter.ts`
owns EIP-3085 intake and decisions plus connected-site chain-switch notices,
including origin-bound RPC validation and network registry commits. Both run
after provider validation and pass the exact sender/authorization metadata
into existing policy boundaries. Their persisted prompts have no age-based
expiry; the shared metadata lifecycle service only handles explicit origin
invalidation.

Single transaction and signature transport is delegated to
`background/signingRequestRouter.ts`. Provider intake keeps the exact sender,
tab, frame, window, and authorized origin supplied by the composition root;
trusted-UI reads, rejection, and cancellation preserve the synchronous
first-action claim and durable-result ordering of the underlying domain
services. A read-only `getTransactionNonce` route resolves only the account
pinned to a PK/seed/Ledger/Trezor request and does not claim or advance it. The
five single-transaction confirmation paths move together through
`background/transactionExecutionRouter.ts`: immediate Bankr submission,
background Bankr submission, local private-key/seed-phrase execution, and
Ledger/Trezor execution all claim `transaction:<id>` with action `confirm` before
invoking their injected domain handler. Immediate confirmation retains the
existing terminal-result non-overwrite check, and local/Ledger confirmation
retains explicit-tab then sender-tab resolution plus the applicable function,
gas, force-inclusion, fee-token, and nonce arguments. Internal transfer intake
forwards the complete message without creating a false signing claim.

`background/swapExecutionRouter.ts` forwards exact account/address locks to the
direct Bankr/local, Bankr batch, and local atomic paths. Every path first enters
the injected `internalOperation` reset barrier; signer-specific effect leases
remain below it in `transactions/swaps/`. `background/sponsoredTransferRouter.ts`
uses the same barrier only for relayer submission, while status reconciliation
stays fail-closed with `hasUnresolved: true` and acknowledgement remains
retryable. `background/transactionStatusRouter.ts` separately handles only
trusted-UI history, processing, failed-notification, nonce-cache, enrichment,
and receipt-status messages. These transport routers do not resolve credentials
or perform signing, submission, receipt polling, or request authorization
themselves.

`background/resetRouter.ts` owns the trusted-UI `privacyGetResetRisk` and
`resetExtension` routes; `background/reset/execution.ts` contains the injected,
audit-sized destructive sequence. Reset requires an explicit boolean Shield-loss
acknowledgement whenever the public preflight detects Shield data. It installs
the global pending-resolution barrier synchronously only after that gate, then
performs the serialized restored-master proof, unresolved sponsored-intent
guard, auth and WalletConnect invalidation, secret-locked security reset, exact
local/sync manifest deletion, badge cleanup, and notification cleanup in
released order. Its response channel remains open for the complete asynchronous
sequence.

Read-only quote and token helper transport is also separated from effectful
execution. `background/swapBridgeDataRouter.ts` owns exact swap/bridge request
shapes, source/destination chain discovery, cached bridge tokens/chains, and
swap token-list reads. `background/tokenDataRouter.ts` owns token metadata and
custom-token CRUD, price/image/CoinGecko/logo helpers, and allowance/balance
reads. Both run only after the exhaustive audience gate; avatar proxying keeps
its defense-in-depth exact Wallet UI check, while all asynchronous response
shapes and Chrome channel lifetimes remain unchanged.

`background.ts` is now a five-line MV3 entrypoint that only invokes
`background/bootstrap.ts`. Bootstrap constructs the audit-sized route families
under `background/composition/`, creates the ENS-first/audience/provider-gated
`background/messagePipeline.ts`, and hands it to
`background/composition/lifecycle.ts`. That lifecycle composition registers
storage/auth-lock, tab-account, maintenance, install/update, startup recovery,
action fallback, trusted-UI ports, the single ordered `onMessage` listener, then
notification clicks. The focused callback implementations remain under
`background/lifecycle/`, whose README records service-worker execution order.

| Type                               | Description                                                                                     |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| `getProviderRequestSurfaceHint`    | Consume the current window's short-lived request-family hint so a cold renderer waits for the matching approval queue |
| `getPendingTxRequests`             | Get all pending tx requests                                                                     |
| `getPendingTransaction`            | Get specific tx details                                                                         |
| `isApiKeyCached`                   | Check if password needed                                                                        |
| `unlockWallet`                     | Unlock wallet with password                                                                     |
| `privacyEnsureInitialized`         | Wallet-UI-only, status-only first-Private-mode initialization with a Shield-screen retry; phrases and keys never enter the renderer |
| `privacyRunShieldReadinessCheck`   | Wallet-UI-only diagnostic for the active deployment plus fixed-proof readiness; responses contain no contract data, proofs, signals, fixtures, or timing data, and the normal Shield UI does not invoke it |
| `privacyRunProverSelfTest`         | Wallet-UI-only QA route returning only aggregate packaged self-test timing; no proof, signal, fixture, or input leaves the background |
| `privacyQuoteShield`               | Wallet-UI-only, exact-account active-chain ETH balance/fee/gas quote; impersonators rejected and all values serialized without creating an intent |
| `privacyPrepareShieldReview`       | Wallet-UI-only master-authorized preparation; exact request/account checks and independent calldata decode occur in the background, while only a public ready summary reaches the renderer |
| `privacyPrepareShield`             | Wallet-UI-only master-authorized durable preparation; reserves one encrypted deposit index and returns only a sanitized public pending summary without signing/submission |
| `privacyListShieldOperations`      | Wallet-UI-only bounded Activity read of sanitized pending summaries; encrypted calldata, precommitment, and index stay in the background-owned database |
| `privacyGetRecoveryStatus`         | Wallet-UI-only non-secret Shield recovery/backup status |
| `privacyRevealRecovery`            | Wallet-UI-only explicit main-password reveal; returns plaintext only to the exact trusted Settings document |
| `privacyRestoreRecovery`           | Wallet-UI-only explicit main-password restore; replacement requires exact-revision backup proof and two confirmations, while agent sessions fail closed |
| `privacyRescanRecovery`            | Wallet-UI-only master-authorized bounded event/commitment rebuild |
| `privacyGetResetRisk`              | Wallet-UI-only public Shield-data/backup preflight used before destructive reset |
| `getPasskeyUnlockStatus`           | Get local passkey wrapper status and WebAuthn credential metadata                                |
| `canSetupPasskeyUnlock`            | Preflight cached-master-session passkey setup before opening the platform credential prompt       |
| `verifyPasskeySetupPassword`       | Verify explicit master password before creating a passkey credential from a step-up setup screen  |
| `verifyMasterPassword`             | Verify an explicitly entered master password for sensitive Settings step-up flows                |
| `setupPasskeyUnlock`               | Store passkey wrapper from an active master-password session                                     |
| `setupPasskeyUnlockWithPassword`   | Verify master password, store passkey wrapper, and hydrate the master session from an explicit-password setup flow |
| `unlockWithPasskey`                | Hydrate a master session from V1 general-key or V2 general+mnemonic WebAuthn PRF wrappers         |
| `removePasskeyUnlock`              | After explicit master verification, prove complete general-vault and V2 mnemonic recovery before removing the local passkey; V1/no-mnemonic stays compatible |
| `lockWallet`                       | Lock wallet (clear cached credentials)                                                          |
| `resetExtension`                   | Reset wallet identity state after the exact boolean Shield-loss acknowledgement gate, using the exact `storage/resetManifest.ts` key/prefix manifest through `walletResetStorage.ts`; clears secrets, accounts, pending requests, WalletConnect routing, cross-dapp batches, tx history, wallet portfolio state, privacy databases, transient result keys, and session auth state |
| `confirmTransaction`               | User approved tx (sync, waits)                                                                  |
| `confirmTransactionAsync`          | User approved tx (async, Bankr API). Optional `functionName` field                              |
| `getTransactionNonce`              | Read the next pending nonce for the exact PK/seed/Ledger/Trezor account pinned to a pending transaction; does not reserve it |
| `confirmTransactionAsyncPK`        | User approved tx (async, PK/seed local sign). Optional `functionName`, `gasOverrides`, and validated native-gas `nonce` fields |
| `confirmTransactionAsyncLedger`    | User approved tx through Ledger. Optional `functionName`, `gasOverrides`, and validated `nonce` fields |
| `estimateGas`                      | Estimate gas for pending tx (returns `GasEstimate` with fees, balance, USD price)               |
| `updatePendingTxRequestData`       | Persist edited calldata for a pending single transaction                                        |
| `rejectTransaction`                | User rejected tx                                                                                |
| `getPendingSignatureRequests`      | Get all pending signature requests                                                              |
| `rejectSignatureRequest`           | User rejected signature request                                                                 |
| `cancelTransaction`                | User cancelled in-progress tx                                                                   |
| `clearApiKeyCache`                 | Legacy alias for full auth-state teardown (`clearAllAuthState`)                                 |
| `getCachedPassword`                | Check if password is cached                                                                     |
| `getCachedApiKey`                  | Get decrypted API key (if cached). **Sender-verified**: extension pages only                    |
| `saveApiKeyWithCachedPassword`     | Save new API key using cached password                                                          |
| `saveBankrApiKeyAndAddress`        | Save a Bankr account's API key and update that account's wallet address in `accounts[]`         |
| `changePassword`                   | Re-verify the master password, prove general-vault and V2 mnemonic/account recovery, complete partial legacy migrations, atomically rotate wrappers/V1 ciphertext, clear secondary factors, and lock |
| `isSidePanelSupported`             | Check if browser supports sidepanel                                                             |
| `getSidePanelMode`                 | Get current sidepanel mode setting                                                              |
| `setSidePanelMode`                 | Set sidepanel mode (true/false)                                                                 |
| `setArcBrowser`                    | Mark browser as Arc (disables sidepanel)                                                        |
| `getAutoLockTimeout`               | Get current auto-lock timeout (ms)                                                              |
| `setAutoLockTimeout`               | Set auto-lock timeout (ms)                                                                      |
| `getTxHistory`                     | Get completed transaction history                                                               |
| `clearTxHistory`                   | Clear all transaction history                                                                   |
| `fetchTokenInfo`                   | Resolve ERC-20 name/symbol/decimals through background RPC helpers                              |
| `resolveTokenMetadata`             | Resolve token metadata and logo, including user custom tokens                                   |
| `lookupCustomToken`                | Read-only lookup in `customTokens`                                                              |
| `addCustomToken`                   | Add a manual/custom token through the background-owned `customTokens` write path                 |
| `updateCustomToken`                | Edit a manual/custom token through the background-owned `customTokens` write path                |
| `removeCustomToken`                | Remove a manual/custom token through the background-owned `customTokens` write path              |
| `getAccounts`                      | Get all accounts (metadata only)                                                                |
| `reorderAccounts`                  | Persist an exact permutation of all account IDs as the canonical picker order; rejects stale, missing, duplicate, or unknown IDs |
| `getAddressContacts`               | Read the sanitized local-only EVM contact list |
| `createAddressContact`             | Validate and alphabetically insert a unique address/label contact |
| `updateAddressContactLabel`        | Update a contact label without changing its manual position |
| `removeAddressContact`             | Remove a contact by normalized address |
| `reorderAddressContacts`           | Persist an exact permutation of all saved contact addresses |
| `getActiveAccount`                 | Get currently active account                                                                    |
| `setActiveAccount`                 | Set active account by ID (also updates storage address)                                         |
| `addPrivateKeyAccount`             | Import new private key account                                                                  |
| `removeAccount`                    | Remove account by ID only after two Shield-safety checks reject unresolved operations, active ragequit, unspent commitments, or unverifiable privacy identity state |
| `getTabAccount`                    | Get account for specific tab                                                                    |
| `setTabAccount`                    | Set account for specific tab                                                                    |
| `confirmSignatureRequest`          | Sign message (PK accounts only)                                                                 |
| `revealPrivateKey`                 | Reveal private key (requires password verification). **Sender-verified**                        |
| `updateAccountDisplayName`         | Update account display name                                                                     |
| `addImpersonatorAccount`           | Add view-only impersonator account (address only)                                               |
| `generateMnemonic`                 | Generate fresh BIP39 mnemonic (no storage). **Sender-verified**                                 |
| `addSeedPhraseGroup`               | Generate/import mnemonic, prevalidate that at least one requested index is importable, create seed group, derive the requested set of indices (defaults to `[0]`; handles PK collision, silently skips already-imported non-PK addresses) |
| `previewSeedAddresses`             | Derive a paginated range of addresses from a candidate mnemonic without persisting anything (used by the import picker). **Sender-verified** |
| `deriveSeedAccount`                | Derive next account from existing seed group (handles PK collision)                             |
| `revealSeedPhrase`                 | Reveal mnemonic (requires master password verification). **Sender-verified**                    |
| `getSeedGroups`                    | Get all seed group metadata                                                                     |
| `renameSeedGroup`                  | Rename a seed group (broadcasts accountsUpdated)                                                |
| `initiateTransfer`                 | Create pending tx for extension-initiated token transfer                                        |
| `GET_CLEAR_SIGNING_DESCRIPTOR`     | Resolve an ERC-7730 descriptor for `{ chainId, address, kind }`, optionally disambiguated by calldata `selector` or EIP-712 `formatKey`. Public metadata only; no credentials. |

### Background → Views (chrome.runtime broadcast)

| Type                         | Description                                     |
| ---------------------------- | ----------------------------------------------- |
| `txHistoryUpdated`           | Notifies views with compact `txId`, `ownerAddress`, `chainId`, and optional `changedKeys`; no transaction or transfer payload is broadcast. |
| `newPendingTxRequest`        | Notifies views of new pending transaction       |
| `newPendingSignatureRequest` | Notifies views of new pending signature request |
| `accountsUpdated`            | Notifies views that accounts list changed       |
| `addressContactsUpdated`     | Notifies views that the ordered contact list changed |
| `walletLockedExternal`       | Force-lock signal (password rotation, agent removal, manual lock) — all surfaces route to unlock screen. Manual lock adds `suppressPasskeyAutoPrompt: true` so only already-open surfaces skip their automatic biometric prompt. |
| `walletLockFailedExternal`   | Fail-closed manual-lock signal — every open wallet surface purges renderer auth state, suppresses automatic biometric prompting, and shows the blocking retry screen. |
| `walletUnlockedExternal`     | Unlock-sync signal — sibling surfaces (sidepanel + full-screen tab) auto-unlock by re-running their post-unlock flow against the SW credential cache |
| `ping`                       | Check if any extension view is open             |

### Views → Background (response)

| Type   | Description                      |
| ------ | -------------------------------- |
| `pong` | Response indicating view is open |
