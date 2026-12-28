# Estimated changes, gas and fee payment

### Estimated permission changes

The transaction, ERC-5792 batch, cross-dapp batch, and Safe confirmation
surfaces include ERC-20/ERC-2612 and Permit2 permission increases in
`Estimated changes`. Permission rows render before Send/Receive deltas;
unlimited allowances use danger styling, and bounded or unverified grants use
warning styling. The projection is account-address based and runs before any
signing path, so Bankr, private-key, seed-phrase, Ledger, and reject-only
impersonator review surfaces share the same read-only behavior.
The approval simulation can take its block number from a concurrent latest
header read for gas on the same chain and endpoint. It fetches a pinned
timestamp only for Permit2 expiry. Late residual detection still reads a
fresh block and independently verifies the final allowances.

The same simulation also projects verified residual ERC-20 allowances for
tokens leaving the reviewed account. Those rows render after Send/Receive as a
separate `Approval remains` warning so an existing spend approval is not
mistaken for an asset delta.
One strict standalone ERC-20 `approve(address,uint256)` request, including
`approve(spender, 0)`, omits the whole `Estimated changes` section because its
editable approval card in Request details is the more complete single source
of review truth. `increaseAllowance`, legacy `increaseApproval`, permits, opaque nested approvals,
multicalls, batches, and Safe requests retain the simulation section because
they do not use that standalone editable approval presentation.

Permission discovery combines two bounded sources. Local decoding covers
direct ERC-20 `approve`/allowance mutations, ERC-2612 `permit`, Permit2
approve/permit/lockdown, self-delegatecall `multicall(bytes[])` contracts,
canonical Multicall3, ERC-7821 execution batches, and Safe MultiSend CALL
entries. Separately, the first `eth_simulateV1` execution
collects ERC-20 and canonical Permit2 approval events from successful calls,
which exposes approvals nested inside otherwise opaque protocol calldata.
Events identify candidate owner/token/spender pairs; they are not treated as
proof that an allowance remains.

For every candidate pair, `approvalSimulation.ts` reads allowance at the
pinned parent block and replays the exact reviewed call sequence at that same
block with final allowance reads appended. A verified ERC-20 row is emitted
only when the final allowance exceeds pre-state. A verified Permit2 row is
emitted only when the effective live amount increases or the same live amount
receives a later expiry. Consequently an approval fully spent, expired,
reduced, or revoked later in the same batch is omitted.

If the first `eth_simulateV1` pass is unavailable, a single transaction or
atomic batch can still check locally discovered ERC-20 grants. One pinned
`eth_call` reads allowances before and after replaying the ordered calls
through the isolated owner simulator. Only a successful replay with both
reads for a pair can verify or suppress its warning. Runtime discovery
remains incomplete because this fallback cannot see additional event-only
grants. Permit2, separate transactions, Safe previews, owner self-calls and
incomplete call sequences retain unverified grants on this path.
Missing readbacks or a failed second pass also keep unverified warnings.
An exact outer Safe revert suppresses all permission rows, while an unavailable
outer pass downgrades underlying-call rows to unverified.

Residual-approval discovery is a separate late task and never delays the
primary asset-change response. Successful positive outgoing fungible ERC-20
`Transfer` logs retain the current per-call target fallback, and an exact
successful `Approval` event may identify another spender. When the configured
RPC supports `debug_traceCall` with `callTracer`, one state-overridden
sequential request trace also finds successful nested
`token.transferFrom(owner, recipient, amount)` frames: the token is the frame
target and the actual spender is its immediate EVM caller. Trace evidence wins
over an Approval event, which wins over the per-call target when the same pair
is found more than once. Incoming, zero-value, wrong-owner, delegatecall,
reverted, malformed, over-depth, and truncated trace candidates are ignored or
mark detection incomplete.

The late read path is rate-limit conscious. Trace and log discovery run
concurrently at one pinned block. A single isolated TxSimulator `eth_call`
reads all candidate allowances, executes the complete reviewed call sequence
with the simulator installed at the wallet or Safe address, then reads every
allowance again. A residual warning is released only when the request and both
allowance reads succeed and final `allowance(owner, spender)` is nonzero. This
retains unchanged unlimited allowances. Residual metadata uses one bounded
token enrichment pass and never resolves spender names.

Tracing uses only the selected configured RPC: at most one trace per request,
a five-second deadline, 2 MiB response ceiling, 512-frame and 32-level parser
bounds, no same-request retry, ten-minute supported/unsupported endpoint
caching, and a one-minute transient cooldown. Unsupported, busy, or failing
trace endpoints silently retain Approval-event and per-call target discovery.
No third-party simulator or WalletChan proxy is used.

When the background confirms that a residual row is actionable, the review UI
offers `Revoke?` with a hover/focus explanation of the appended batch call.
When two or more actionable rows remain, one centered `Revoke all` action
submits every displayed token/spender pair through the same request-family
mutation in one operation.
The late detector resolves the durable transaction, ERC-5792 bundle,
cross-dapp batch, or Safe proposal entirely in the background and returns only
short-lived opaque detection/evidence IDs alongside display rows. The
renderer sends those IDs back; it does not authorize token, spender, calldata,
or source-call selection. Before mutation, the background re-resolves the
pending request and requires the exact account/chain/call fingerprint to match
the in-memory five-minute evidence record. It then constructs canonical
`approve(spender, 0)` calldata from the bound evidence and appends it after the
dapp-authored calls.
Bulk cleanup validates and deduplicates the complete bounded list, verifies
capacity before writing, and performs one durable update so it cannot expose a
partially modified request. The resulting call-list change triggers one fresh
simulation; pairs whose final allowance is zero disappear while any remaining
nonzero pair stays actionable.
For an ERC-5792 request this mutates the still-pending bundle and marks atomic
execution required. For a staged user-assembled batch it appends a
wallet-generated entry. For a single transaction it durably stages the source
transaction and cleanup together before removing the original pending row,
converting review to the existing user-assembled atomic batch flow. The
generated entry inherits the original transaction or bundle authority group
but never receives its own dapp result; completion still publishes exactly one
`txResult` or bundle status for the original request. Removing or rejecting the
source also removes its generated cleanup.

Private-key and seed-phrase EOAs expose the actions only where the existing
WalletChan EIP-7702 atomic-batch capability is available. Safe proposals expose
it on supported Safe chains only while the proposal is unsigned and editable;
the background rebuilds the same-nonce proposal with the exact final
zero-value Safe CALL set after re-verifying the live Safe configuration and
version. Bankr requests expose cleanup on Bankr-supported chains through
the existing atomic Bankr batch path, including single-transaction conversion
and staged cross-dapp batches. Original source entries retain their pinned
credential tags; generated cleanup inherits source authorization and creates
no independent provider result. Changed calls invalidate exact-call fee quotes.
Ledger and impersonator reviews remain informational because neither has a
released atomic request-mutation path. The renderer's disabled state is
presentation only: every background handler independently rechecks the pinned
account, chain capability, request phase, aggregate call limit, duplicate
cleanup, and every source identity under the owning storage lock.

Permission-increase projection never uses the balance/allowance state
overrides employed by asset-preview retry. Residual projection uses only its
isolated trace/allowance simulator methods and never affects
signing/submission. Candidate rows are capped at 64; static recursion is capped
at four levels and 128 calls; configured RPC request/response/deadline bounds
still apply. Opaque calldata or malformed RPC output never produces a verified
claim on its own. ERC-7674 temporary approvals and Permit2 residual cleanup are
outside the current scope.

### Gas Estimation

`src/chrome/gasEstimation.ts` + `src/components/GasEstimateDisplay.tsx`:

Pre-confirmation gas estimation shown on the transaction confirmation screen. Fetches gas limit, EIP-1559 fees, sender balance, and native token USD price.

The historical `gasEstimation.ts`, `feeEstimation.ts`, and
`batchGasEstimation.ts` paths are policy-free compatibility facades. Focused
implementations live under `chrome/gas/`: fee math and fee RPC fallbacks,
single transaction policy/orchestration, and the sequential batch
`eth_simulateV1` -> TxSimulator injection -> independent-estimate fallback
ladder are separately auditable. See `chrome/gas/README.md`.

**Background estimation (`gasEstimation.ts` + `feeEstimation.ts`):**

- Uses viem `createPublicClient` with cached clients (keyed by chainId) and the shared configured-RPC resolver
- Parallel RPC calls: `estimateGas` (gas limit + 20% buffer), `estimateFeeTiers` (EIP-1559 fees from `eth_feeHistory`), `getBalance` (sender balance)
- CoinGecko price fetch with 60s in-memory cache for USD display
- Background CoinGecko service with shared storage-backed cache for native asset prices/logos
- If dapp provided gas params (`gas`, `maxFeePerGas`, `maxPriorityFeePerGas`, `gasPrice`), uses them as defaults and suppresses the tier picker
- Legacy dapp `gasPrice` is treated as the total per-gas price when translated to EIP-1559: `maxFeePerGas = gasPrice` and `maxPriorityFeePerGas = max(gasPrice - baseFee, 0)`. It must never be copied into both fields, which would double-count base fee and falsely block confirmation.
- Returns `GasEstimate` with `dappProvidedGas` flag, optional `tiers` (Slow / Standard / Fast preset fees), and `predictedNextBaseFee`

**Fee estimation (`feeEstimation.ts`):**

`estimateFeeTiers(client, chainId)` is the single source of truth for EIP-1559 fees. It runs `eth_feeHistory` over the last 10 blocks at the 50p reward, applies an IQR outlier filter + zero-tip drop, and emits three tiers: **slow = p25 / standard = p60 / fast = p90** of the cleaned sample. Each tier's `maxFeePerGas` is `predictedNextBaseFee × multiplier + tip` (multipliers: slow 1.25× / standard 1.50× / fast 2.00×). Ethereum mainnet uses a positive 100,000 wei (0.0001 gwei) priority floor when recent nonzero block rewards or a positive `eth_maxPriorityFeePerGas` response are available. This is a dust floor, not an inclusion guarantee or a fixed suggested tip: higher observed demand still wins. Tier spacing remains 12%; gas-limit buffers and base-fee headroom are unchanged. Missing, all-zero, malformed, or unsupported history falls back to the configured RPC priority suggestion; if that is also unusable, the previous 0.05 gwei Ethereum fallback remains. The legacy gas-price fallback and all other networks retain their previous floors. Fee history accepts at most ten single-percentile rows of bounded unsigned hex quantities. No fee-service endpoint or account-bearing request is introduced. Replacement requests still enforce their original-fee bump even when current market estimates are cheaper. `estimateFees()` is a thin wrapper that returns the standard tier — used by force-inclusion paths and any caller that doesn't want the picker. The `predictedNextBaseFee` is the EIP-1559 next-block predictor (no decreases — sticky downward to avoid stuck-tx pathology).

**UI component (`GasEstimateDisplay.tsx`) + tier picker (`GasTierPicker.tsx`):**

- Collapsible box showing estimated gas fee in ETH + USD (collapsed) with detailed breakdown (expanded)
- **PK/Seed accounts** with tiers available: 4-button segmented control (Slow / Standard / Fast / Custom) at the top of the expanded panel. Tier selection auto-populates the Priority + Max Fee inputs from the corresponding preset. Last preset choice persists to `chrome.storage.sync.defaultGasTier`.
- **Custom tier** opens the editable Priority + Max Fee + Gas Limit rows. Priority and Max Fee are coupled: editing Priority recomputes Max Fee = predictedNextBaseFee × 1.5 + Priority unless the user has manually edited Max Fee (sticky-edit; flips a `[linked] → [manual]` badge). The relink icon next to the badge restores the formula. Max Fee < Base Fee + Priority blocks Confirm (bubbled to parent via `onValidityChange`).
- **Bankr accounts**: All read-only with "Gas managed by Bankr API" note. Picker hidden.
- **Impersonator accounts**: All read-only. No Confirm button.
- When dapp provided gas params, picker is suppressed and the editable fields show in Custom-style mode.

**Batch tx tier picker (`MultiTxGasEstimateDisplay.tsx`):**

For non-atomic PK/SP batches (and cross-dapp batches), one shared `<GasTierPicker>` at the top applies its Priority / Max Fee uniformly to every call. Per-call gas limit editor stays as before. Atomic Bankr batches keep their server-managed gas UX. Same Custom-tier coupling rules as the single-tx editor.

**Dapp-provided gas as a floor (non-atomic path):** When the input transactions carry a `tx.gas` value (e.g., a swap response from `/api/swap/quote` whose gas was already estimated + buffered server-side), the component clamps each per-call gas limit to `max(simulated × buffer, dapp_tx_gas)` after `estimateBatchGasSequential` returns. This prevents simulator under-estimates — `eth_simulateV1` has been observed ~25% below real need for Uniswap V4-with-hooks swaps on Base, regardless of RPC provider — from silently downgrading a correct API value at signing time. The user can still edit downward in the picker. See `_docs/SWAP.md` ("Gas budgeting") for the full background.

**Ordered local multi-tx broadcast:** Non-atomic PK/SP dapp batches and direct
swap/bridge multi-tx submissions pre-assign sequential nonces, then broadcast
one raw transaction at a time. Each signed tx still carries explicit gas and fee
params so no gas/fee estimation runs during broadcast. If nonce N fails before
the raw tx is accepted, the nonce cache is reset and nonce N+1... rows are
marked failed/skipped instead of being signed; this prevents stale higher-nonce
transactions from executing later after a future user tx fills the gap. If the
RPC may have accepted nonce N but its response was lost, the locally derived
hash is retained as `broadcastUncertain`, the higher-nonce tail is skipped, and
the current row remains pending instead of inviting a retry at another nonce.

**Warnings:**
| Condition | Display |
|---|---|
| `eth_estimateGas` reverts | Red banner: "TX MAY REVERT: {reason}" |
| gas cost + tx value > balance | Yellow banner: "INSUFFICIENT BALANCE FOR GAS" |
| RPC unreachable | Muted text: "Gas estimate unavailable" (non-blocking) |
| CoinGecko fails | ETH amount shown, no USD |
| Invalid user gas input | Red border on field, overrides nullified |

**Gas overrides flow (PK/Seed accounts only):**

```
GasEstimateDisplay → onGasOverrides(overrides) → TransactionConfirmation state
  → confirmTransactionAsyncPK message includes gasOverrides
  → transactions/localExecution.ts merges into tx (clears legacy gasPrice to avoid EIP-1559 conflict)
  → signAndBroadcastTransaction(privateKey, txWithGas, rpcUrl)
```

**Editable transaction nonce flow (PK/Seed/Ledger native-gas only):**

```
TransactionConfirmation → getTransactionNonce(txId) reads the pinned account
  → Advanced details edits a validated decimal nonce
  → confirmTransactionAsyncPK / confirmTransactionAsyncLedger includes nonce
  → localExecution / ledger transactionExecution reserves and signs that exact nonce
```

**Shared utilities (`lib/gasFormatUtils.ts`):** `formatEth()`, `formatGwei()`, `formatNumber()` — extracted from `TxDetailModal.tsx` for reuse.

### Fee-token gas payment (Pimlico ERC-4337 v0.7)

`src/chrome/feePayment/` is the isolated ERC-4337/Pimlico domain for paying a
transaction fee in an address-pinned Pimlico token while retaining the current native-gas path.
The complete architecture and rollout gates are in
[`_docs/GAS_ABSTRACTION.md`](../GAS_ABSTRACTION.md).

The implemented domain contains:

- `constants.ts`: WalletChan's official Stateless DeleGator and its immutable
  EntryPoint v0.7 address;
- `tokens.ts`: address-pinned native/ERC-20 capability catalog. The current
  live-verified matrix is Ethereum (USDC, USDT, stETH, wstETH, WETH), Optimism
  (USDC, USDC.e, USDT, stETH, wstETH), Base/Polygon/Arbitrum (USDC, USDT), BNB
  Chain/Linea (USDT), MegaETH (USDm, USDT0), Monad (USDC, WMON), and USDC on
  Ethereum Sepolia, Optimism Sepolia, Arbitrum Sepolia, Polygon Amoy, and Base
  Sepolia;
- `pimlicoTypes.ts`: local v0.7 PackedUserOperation, EIP-7702 authorization,
  quote, paymaster, gas-estimate, and receipt shapes;
- `pimlicoClient.ts`: bounded JSON-RPC transport for token quotes, paymaster
  stub/final data, gas-price tiers, UserOperation estimation/submission, and
  receipts;
- `userOperation.ts`: byte-compatible single/batch DeleGator calldata, v0.7
  packing, the official recoverable estimation stub,
  and `EIP7702StatelessDeleGator` EIP-712 signing;
- `authorization.ts`: converts WalletChan's existing local EIP-7702 signature
  into Pimlico RPC shape and enforces the third-party-sender rule: the tuple
  uses the EOA's current nonce, not the direct type-4 path's `txNonce + 1`;
- `paymaster.ts`: Pimlico singleton-paymaster maximum-cost arithmetic and exact
  selected-token approval construction;
- `prepareUserOperation.ts`: quote -> unsigned dummy-approval simulation ->
  allowance-aware bounded approval -> stub paymaster data -> final gas estimate
  -> signed paymaster data. The signed paymaster response is always applied
  last; no UserOperation field is estimated or mutated afterward. Optional gas
  limits omitted by the final paymaster response preserve the last successful
  estimate instead of being reset to zero.
- `chainState.ts`: configured-RPC reads for the official onchain delegate,
  EntryPoint nonce, EOA authorization nonce, token balance, and paymaster
  allowance;
- `quotes.ts`: 45-second in-memory quotes pinned to request family/id, exact
  calls, account, chain, EntryPoint nonce, and delegation state. Fresh accounts
  use a dummy `eip7702Auth` plus an exact sender-code state override during
  estimation, so the official delegate executes for gas/paymaster simulation
  without creating or exposing a real authorization signature before the final
  Confirm action. The proxy permits only the operation sender and the official
  `0xef0100 || delegate` designator in that override, and never permits an
  override on submission;
- `signing.ts`: local PK/seed EIP-712 signing or Bankr `/wallet/sign` signing,
  with recovered-signer verification inherited from `bankr/signing.ts`;
- `execution.ts`, `batchExecution.ts`, and
  `crossDappBatch/feePayment.ts`: consume a quote once, recheck account, nonce,
  delegation, balance, allowance, and pending-request authorization, then sign
  and submit the exact final UserOperation;
- `submission.ts`: computes the exact EntryPoint v0.7 UserOperation hash,
  persists that hash and public routing fields immediately before broadcast,
  removes it after a definite rejection, and retains it when the submit
  response is outcome-unknown;
- `receiptValidation.ts`: independently fetches the chain receipt and requires
  a matching EntryPoint `UserOperationEvent` for the exact hash and sender
  before Activity or ERC-5792 status becomes terminal; the verified event also
  supplies the exact paymaster used to classify the settled token charge;
- `pendingOperations.ts` and `recovery.ts`: serialize bounded recovery-record
  mutations and reconcile deterministic hashes after MV3 restarts without
  persisting calldata, authorization tuples, or UserOperation signatures;
- `capabilities.ts`: native/token eligibility for pinned single, ERC-5792,
  cross-dapp batch, Safe-execution, and reviewed internal Swap calls, including
  precise fresh-account, different-delegate, Bankr, RPC, deployment, and
  unsupported-chain outcomes. Cross-dapp discovery resolves the active batch
  and exact pinned account in the background; the renderer supplies only its
  synthetic request ID.

The client accepts only an HTTPS WalletChan proxy URL (localhost is allowed for
development), uses the shared bounded HTTP reader, omits ambient credentials
and referrers, pins JSON-RPC IDs, validates all returned hex/address fields,
rejects unrequested token quotes, and rejects a paymaster address that changes
after quote selection. A Pimlico API key must never be compiled into the
extension.

`FeePaymentSelector.tsx` is shared by normal, ERC-5792, cross-dapp,
executable Safe, and in-wallet Swap confirmation. Normal
confirmation includes injected and WalletConnect transactions, extension-
initiated Send requests, replacements, and other requests persisted through
the pinned single-transaction queue. It uses
the standard bottom action sheet, keeps native payment as the default, shows
amount, stablecoin fiat equivalence, live balance, and insufficiency for native
and every funded catalog token, identifies assets with their token logos where available, discloses a one-time
official smart-account upgrade, and disables Confirm until a current
request-pinned quote exists. The parent confirmation owns the completed quote;
the selector derives its displayed maximum and balance from that same object
instead of keeping a second copy. Native and force-inclusion paths remain
unchanged; there is no silent fallback from a failed token operation to native
payment.

At Safe quorum, the selector is keyed by the proposal ID and currently selected
private-key/seed-phrase executor. Option discovery reads that executor's token
balances and delegation on the proposal chain. A quote binds the exact outer
`execTransaction` call, Safe proposal, chain, executor account/address, and
EntryPoint/delegation snapshot. Switching executors restores native payment and
invalidates the old quote. Token-funded Safe execution persists only the
deterministic UserOperation hash plus public executor/fee-token routing data;
startup and alarm reconciliation require the matching onchain EntryPoint event
before applying the Safe result or returning the real transaction hash to the
connected app.

Cross-dapp confirmation uses the same batch fee row, action sheet, quote
loading/error states, funded-token fallback, and Advanced fee disclosure as an
ERC-5792 batch. Its `crossDappBatch` quote family binds the active batch's
creation-derived request ID, exact ordered calls, account ID/address, chain,
nonce, delegate, token, and paymaster state. Edited or appended calls reset the
selection to native. Confirm revalidates every contributing
injected/WalletConnect authority before signing and again immediately before
broadcast. Source dapp promises remain pending until an independently verified
EntryPoint receipt supplies the real transaction hash; a bounded public-only
map of transaction and ERC-5792 bundle IDs lets restart recovery fan that one
result back to every source.

New token-funded history stores only `{ token, amountWei? }`: the lowercase
contract is committed before broadcast and the settled base-unit charge is
filled from the verified paymaster's onchain `UserOperationSponsored` event.
Its exact `tokenAmountPaid` identifies a matching treasury debit or
charge/refund pair even when the treasury differs from the paymaster contract.
Those transfers are removed from ordinary Balance changes without hiding
unrelated same-token activity. Metadata and price are resolved lazily through
the shared chain/address caches when Transaction details opens. Its compact fee pill and
Advanced gas section show the ERC-20 logo, amount, and USD value; outer bundler
native gas is never labeled as paid by the wallet. This applies equally to
successful and reverted UserOperations and to single, atomic batch, Swap,
bridge, and Safe executor history. Released symbol-only rows remain readable
but are not migrated.

The shared `components/FeePayment/` selector automatically chooses the first
available catalog ERC-20 with a confirmed positive base-unit balance when the
native estimate reports insufficient funds. Single requests (including Send,
bridge, and dapp requests), ERC-5792 and cross-dapp batches, in-wallet Swap,
and Safe executor reviews all use this policy. The native warning waits for
bounded option discovery; it remains when no eligible funded token exists.
Unknown balances never trigger automatic selection. Selection happens once per
exact request/account/chain/call payload, and a manual choice takes precedence.
Force-inclusion, locked reviews, and account/chain eligibility exclusions retain
their existing policy, including native-only Ledger and view-only restrictions.
A positive token balance is only a selection hint: the existing exact-call quote
must cover the maximum fee before Confirm is enabled. Provider failures require explicit retry; selection and refresh never submit
or sign a transaction.

Fee options read multiple catalog balances in one Multicall3 request. A single
token uses a direct read. Failed subcalls retry individually unless the RPC
itself failed. All-zero balances need no fee delegation check. A funded or
unknown balance still requires the normal eligibility checks before use.
Quote preparation and signing use independent reads.

An exact zero balance omits that catalog token before the options
leave the service worker; native remains available, while unknown reads retain
their existing `Balance unavailable` display and quote-time retry behavior
rather than being misclassified as zero. Once a token is
selected, the compact decision row is reserved for the bounded maximum fee;
the balance is not repeated there. The shared estimating loader is centered
across that row while preparation is pending.

The in-wallet Swap confirmation puts the pinned signing account, shared fee
selector, native gas editor, and final actions in the same non-scrolling bottom
bar used by other transaction reviews. Its renderer creates a fresh internal
request ID for the staged plan and sends only the reviewed chain and bounded
calls for option discovery/quote preparation. The in-memory quote uses the
`internalSwap` family and binds that ID, exact calls, pinned account/address,
chain, nonce, delegate, token, and paymaster state. Final token-paid execution
re-resolves the locked account, revalidates every prepared `from`/chain, consumes
the exact quote once, and routes Bankr or PK/seed signing through the existing
atomic fee-payment batch executor. Native Bankr batch, local EIP-7702, and
sequential swap execution remain unchanged. Ledger and impersonator accounts
cannot select token-paid gas; Safe swaps continue into the Safe proposal flow,
whose executor-specific fee selection happens at quorum.

When simulation shows that the requested transaction would spend too much of the selected token
for the paymaster to collect its fee (`AA50 postOp reverted 0x7939f424`), the
confirmation replaces the provider code with recovery guidance: reduce the
transaction amount or choose another fee token. Other provider errors remain
unchanged for accurate diagnosis.

Fee-option discovery has a 10-second renderer deadline and quote preparation
has a 30-second renderer deadline. The shared `useFeePaymentQuote` hook refreshes
valid ERC-20 quotes 15 seconds before expiry, retaining the current parent-owned
quote and fee display while the next quote is prepared. A successful replacement
updates the review without a loading or expiry-error flash. At most five automatic
refresh attempts are allowed per review; after the fifth refreshed quote expires,
Confirm is disabled and the existing expired-quote Retry action appears. Explicit
Retry or manual token selection resets the five-refresh allowance. Request changes
reset the lifecycle; signer/request/chain/call identity remains pinned by the
existing quote boundary. Submission locks pause refresh and ignore in-flight replies.

If a slow refresh crosses expiry, the old quote is removed from confirmation and
the shared “Estimating Fees” loader appears until completion. A missing response
invalidates the renderer attempt after its deadline and exposes Retry; late replies
cannot restore it. Provider failures do not automatically retry. A failed refresh
may retain the previous quote only while it remains valid, and never extends its
expiry. Switching to native and unmounting cancel timers and stale responses.
Provider calls remain independently bounded in the background transport.

Gas-quote lifetime is independent of signatures/deadlines embedded in the reviewed
calls (for example a Permit2-backed 0x maker order). Refreshing a gas quote keeps
those calls byte-for-byte; it cannot renew their signatures. The shared fee hook
recognizes `SignatureExpired(uint256)` simulation diagnostics and immediately
invalidates the old fee quote even if its local 45-second lifetime remains.
Automatic refresh stops on this failure. The footer shows short recovery copy
with bounded wrapping and fixed Copy/Retry controls; Copy preserves the full
provider diagnostic. For in-wallet swaps, explicit Retry stages a fresh firm swap
quote and new request ID, remounting all review/simulation/fee state. The user must
review and confirm the new plan. External requests instead direct the user to
request fresh transaction data from the originating app. No signature deadline
is edited in place and no transaction is automatically signed or submitted.

Private-key and seed-phrase accounts can attach the one-time official
authorization in the same submitted UserOperation. Bankr accounts use the
remote typed-data signer only when the official delegate is already active;
fresh Bankr accounts receive a precise setup requirement because Bankr does
not expose the special EIP-7702 authorization signer. View-only impersonator
accounts cannot quote or confirm. Contract deployments, Ledger token-funded
signing, impersonated transactions, Max calculations, and force inclusion
remain outside the token-payment execution gate.

The dummy approval uses `uint256.max` only in an unsigned estimation envelope,
matching Pimlico's maintained `permissionless.js` helper. It is always replaced
before typed-data signing: the submitted calls contain either no approval when
the current allowance is sufficient, or `approve(quotedPaymaster,
maximumTokenCost)` for the computed bound. If final paymaster data changes the
bound, preparation rebuilds once and fails closed if the cost does not
stabilize. Every rebuild repeats stub -> estimate -> final paymaster data, so
Pimlico never signs an envelope whose gas fields are subsequently replaced.
Quotes above the selected catalog token's absolute base-unit ceiling are
rejected before signing (100 units for stablecoins and one unit for the
currently enabled non-stable assets).

The website proxy at `/api/gas/pimlico/[chainId]` keeps `PIMLICO_API_KEY`
server-side and is policy-constrained rather than a general authenticated RPC.
Its `tokens.ts` mirrors the extension's exact chain/token address catalog. It
pins every allowed method to WalletChan's EntryPoint and that catalog, bounds
bodies/time/rate, and authenticates submission by recovering the
exact WalletChan sender EIP-712 signature before forwarding
`eth_sendUserOperation`. Attached 7702 authorizations must cryptographically
recover to that same sender and use the official delegate and exact route
chain. `PIMLICO_PROXY_DISABLED=true` is the operational kill switch.

The proxy also accepts Safe4337Module v0.3.0 operations using its 77-byte
`validAfter || validUntil || ownerSignature` format. `safePolicy.ts` verifies
SafeOp typed data through the additive `@walletchan/shared/safe4337` export,
requires zero validAfter and a future expiry within five minutes, and reads
current authority at one block using trusted viem chain RPC defaults. It
requires the canonical Safe 1.4.1 proxy/singleton, one owner with threshold one,
and the pinned module runtime enabled as both module and fallback handler.
Safe operations cannot attach EIP-7702 authorizations. Estimation alone permits
an exact sender-only balance override for this signature format; submissions
never accept overrides. Existing 65-byte EOA verification remains unchanged.
Rate limiting runs before signature/authority checks to bound unauthenticated
RPC work; rejected signatures consume the existing send budget (10/minute/IP).
This backend must be deployed before Bunker self-paid submissions can work;
updating the extension alone leaves the old proxy rejecting Safe signatures.

Every built-in EVM chain addition runs the Pimlico discovery and live-quote
gate in `.agents/skills/walletchan-chain-research/SKILL.md`. The extension fee
catalog and website proxy catalog must change together; the fee-payment token
test compares their normalized chain/address sets so one-sided updates fail.

### Direct ERC-7821 self-call previews

When the selected sender is also the destination of an `execute(bytes32,bytes)`
request, installing TxSimulator there would replace the EIP-7702 delegation.
`simulation/erc7821SelfCall.ts` runs the original call without overrides or
CCIP reads. An execution revert discards all changes. RPC errors leave the
simulation unavailable. After success, only a live delegation and canonical
plain batch with zero outer value qualify for a separate sequential asset
projection. Access-list discovery uses the original calldata. The projection
assumes standard batch semantics and cannot establish what arbitrary delegate
code does. A failed projection cannot change the self-call verdict.
