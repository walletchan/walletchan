# WalletConnect sessions and requests

## WalletConnect Bridge

WalletConnect support is a parallel dapp transport for sites that do not list WalletChan through ERC-6963. It intentionally reuses the same pending request and confirmation machinery as the injected provider.

**UX flow:**

1. Popup → More → WalletConnect.
2. User pastes a `wc:` URI from the dapp.
3. Background `walletConnectPair` pairs through `@reown/walletkit`.
4. The service worker auto-approves the session for the current active signing account and visible chains.
5. Active sessions render on `WalletConnectView`. While any session exists, the home screen shows `WalletConnectBanner` below the pending-request banner.

**Background modules:**

- `walletConnect/client.ts` owns WalletKit initialization, generation-bound SDK listeners, relay recovery, and reset cutover. `sessionCommands.ts` exposes the four UI-only list/pair/disconnect/switch operations; `resultBridge.ts` delivers final `txResult:*`, `sigResult:*`, and `erc7715PermissionResult:*` values without creating another signing path.
- `walletConnect/proposal.ts` normalizes and bounds proposal metadata. `sessionProposal.ts` applies signing-account and visible-chain namespace policy before approval. Proposals with no approvable namespace are rejected and a sanitized `walletConnectProposalRejected` summary is broadcast for the UI.
- `walletConnect/requestRouter.ts` claims and validates every `session_request` before dispatch. `pendingRequests.ts` alone creates pinned transaction/signature confirmation records, keeping account binding and popup effects out of the method router. Duplicate in-flight requests receive `-32002`; stored terminal results replay exactly.
- `walletConnect/batchRequests.ts` adapts ERC-5792 methods to `batchTxHandlers.ts`; `rpcRequests.ts` owns chain mutation and allowlisted bounded read-only RPC forwarding.
- `walletConnect/protocol.ts` persists the first terminal JSON-RPC response before relay delivery. `outbox.ts` replays retained terminal responses and removes them only after successful delivery or confirmed session absence. `sessionPolicy.ts` owns CAIP/account/method rules and sanitized bounded peer metadata.
- `walletConnect/chainState.ts` maintains the WalletConnect-specific `walletConnectChainId`, separate from injected per-tab state, and emits supported `chainChanged` events.
- `walletConnect/keepalive.ts` sends the active-session relay fetch pulse while at least one session exists; it has no credential or wallet-secret dependency.
- `walletConnect/storage.ts` owns the bounded durable claim/route/terminal map and active WalletConnect chain key. Claim-to-route transfer is atomic and the first terminal response wins.
- `walletConnect/reset.ts` tears down sessions/pairings, purges the current SDK
  store best-effort, and commits a fresh `walletConnectStorageNamespace` before
  wallet reset removes secrets. Existing installs with no namespace continue
  to use WalletConnect's legacy unprefixed store until reset; a present
  malformed namespace fails closed rather than silently selecting that legacy
  identity.

**Environment:** WalletConnect uses `VITE_WALLETCONNECT_PROJECT_ID` (or `VITE_WC_PROJECT_ID`) when provided, and otherwise falls back to WalletChan's default public WalletConnect project ID. Every extension-owned WalletConnect Core instance explicitly sets `telemetryEnabled: false`; relay traffic required for pairing and active sessions remains functional network activity.

The pinned `@walletconnect/core@2.23.9` package has a tracked pnpm patch in
`patches/@walletconnect__core@2.23.9.patch`: upstream `EventClient.init()` sends
Pulse analytics even with telemetry disabled. All three published runtime
artifacts now return before reading the client ID when disabled, and the
`sendEvent` boundary independently suppresses analytics with a local empty 204
response. The existing disabled-telemetry constructor still clears only its
analytics queue; relay identity, sessions, pairings and namespace selection are
preserved. No wallet storage migration or additional consent UI is needed.

`tests/walletConnect/telemetry.test.ts` executes the installed ESM and CommonJS
artifacts in production-mode subprocesses with intercepted fetch. It checks
INIT and sink opt-out, no client-ID access or queued-event restore, local queue
cleanup and preserved session/keychain fixtures. An enabled positive control
ensures the SDK's test-mode INIT bypass cannot hide regressions. Recheck this
patch and test whenever upgrading WalletConnect Core.

**Supported request behavior:**

- `eth_sendTransaction` uses the same confirmation screens and Bankr/PK/Seed signing paths as injected dapp transactions.
- ERC-5792 batching is supported over WalletConnect through `wallet_getCapabilities`, `wallet_sendCalls`, `wallet_getCallsStatus`, and `wallet_showCallsStatus`. For signing accounts, `wallet_sendCalls` keeps a durable response route while the user reviews the batch. The first submitted hash or receipt releases the bundle ID. Rejecting before submission returns 4001. WalletKit initialization reconciles outstanding routes against stored bundle status and replays undelivered responses. Safe and Safe Bunker keep their proposal acknowledgement paths. The dapp polls `wallet_getCallsStatus` just like the injected-provider route. Each inner call's native `value` is normalized through `transactionValidation.ts` before the batch is stored; malformed values return a `batchTxAck` error and older malformed pending batches are blocked in the confirmation UI.
- `personal_sign`, `eth_signTypedData_v3`, and `eth_signTypedData_v4` use the same signature confirmation screens. EIP-712 validation/sanitization is shared with the injected-provider path.
- `eth_sign` and deprecated `eth_signTypedData` v1 are rejected.
- `eth_accounts`, `eth_requestAccounts`, `eth_chainId`, `net_version`, `wallet_switchEthereumChain`, and a small read-only RPC allowlist are answered directly in the background.
- WalletConnect chain selection is shared across all WC sessions, not per browser tab. Injected dapps continue to use their existing per-tab content-script chain state.

**Security model:** WalletConnect is a transport only. Request account binding is still pinned at arrival (`accountId`, `accountAddress`, `accountType`), and confirm-time signing resolves the pinned account rather than the currently active account. Private-key, seed-phrase, Ledger, and Bankr accounts approve sessions through their normal confirmation/signing paths. Ledger advertises only single transactions and its supported personal/EIP-712 signatures; ERC-5792 and delegated-permission methods remain excluded. Verified Safe accounts advertise single transactions and ERC-5792 batching, which remain pending until Safe execution produces the result expected by the dapp; EOA-style message signing and delegated permissions are excluded. View-only impersonator accounts cannot approve sessions or sign requests.

## WalletConnect accounts

Add account → WalletConnect shows a QR for an external wallet. This is the
client role. Keep it separate from the WalletKit dapp bridge above.
`chrome/walletConnectSigner/pairing.ts` initializes Sign Client on demand
under a separate prefix derived from the wallet reset namespace. The private
account channel carries QR setup and import. Saving an existing remote
address replaces its binding while retaining the account ID. Removing the
last account using a session disconnects it on a best-effort basis.

The existing pending request routes forward single transactions and personal
or V3/V4 signatures. A missing session before dispatch leaves the review
pending for reconnection. The external wallet broadcasts transactions.
Never submit the returned hash to a local broadcaster. Raw signing, Safe
ownership and delegation remain disabled here.

Remote swaps and bridges use ordered approvals. Wait for each prerequisite
receipt and compare the actual transaction with the reviewed call before
requesting another. Preserve partial Activity and stop if the quote expires,
a call fails or the response is ambiguous.

For ERC-5792, require both send and status grants for native execution.
Only advertise verified atomic support. The account, chain and method must
match. Reject required upgrades and unsupported mandatory capabilities.
Use sequential sends only when atomicity is optional and native execution
is unavailable. Never retry via another transport after dispatch. On reconnect, refresh the execution mode for unsubmitted reviews and
require confirmation of the displayed mode. Partially submitted batches
stay sequential. A known hash stays pending across timeouts and restarts
until the configured chain returns a matching transaction and receipt.
Stop before any unsent calls. Report partial completion if calls remain.

Expose only the local ID and origin-scoped status to the dapp. Reconnect
can send pending batch IDs to the replacement session for status checks.
Require the same account and a status grant on the bundle chain. Recovery
never submits calls.
