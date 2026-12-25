# Gas Tank worker

The trusted account state router exposes balance, history, quote and confirm
by default. snapshot.ts separates management selection from refill permissions.
permissions.ts validates address assignments and cancels outstanding quote requests
when a grant is removed or replaced. Regranting creates a fresh revision.
seedIdentity.ts compares index-zero addresses locally when seed groups change.
Duplicate imports share one index namespace. Deleting the owner revokes grants
and promotes a remaining import. refillJournal.ts reserves pending sender nonces
across tanks. Sender preparation is serialized per chain before device signing.
Expired or detached approvals release unsent nonces while receipt tracking continues.
New tank candidates on imported phrases are checked for Base USDC and a nonzero
transaction count. Neither check proves an address has never received tokens.
registry.ts identifies tanks by seed group and index. selection.ts serializes
management and preference writes. recovery.ts scans explicit Base USDC ranges
without holding the wallet lock. First use delegates to the Bunker phrase-only
writer under its lock when Top up finds no groups. All groups are eligible.
Approval binds the refill job to its seed and address through settlement.
Activity filters by tank address before limiting recent results. Home reads stay valid across account switches while the requesting account and tank remain eligible. identity.ts derives the selected hardened node and signs only
checked withdrawals and refills. No separate account or key is stored.

The fee picker and refill quote can share a home-screen USDC read for 15 seconds
from request start. Explicit home refreshes bypass completed reads. The native
estimate and picker-only reads have a five-second handoff to the quote.
Base USDC reuse requires the same account, seed, session, address and RPC.
Pricing uses the pending request's configured chain ID. Confirmation verifies
the destination RPC chain ID before authorizing the refill. Display and quote
reads call USDC balanceOf directly on the configured Base RPC. Execution
verifies the Base chain ID and reads USDC again before spending.
Automatic prefetch contacts Relay only after the tank covers the configured minimum.
Confirmation reads both balances again before authorizing the refill.

review.ts shares Base USDC pricing for ten seconds while amounts change.
Reviews expire 45 seconds after the original pricing request. The last fee
can predict the next approval and Max transfer for the same recipient and
tank state. Each edit gets a fresh simulation and paymaster authorization.
If the rebuilt calls differ from the simulation, estimate them again.
policy.ts reconstructs the
allowed USDC calls and checks the fee and paymaster. handlers.ts keeps
single-use quotes in memory for up to 45 seconds. execute.ts serializes by
sender, checks state again, and reuses the fee-payment journal, receipt
verification and history. A worker restart discards unsigned quotes. withdrawalRecovery.ts checks the
signed Base paymaster deadline and finalized EntryPoint nonce. An advanced
nonce requires identifying its consuming event. Uncertain submissions are
never replayed. Legacy records without expiry evidence await a receipt.

funding.ts runs behind the trusted swap router. fundingRoute.ts builds a
payer-signed transfer, swap or bridge to the derived tank. Conversion routes
require a positive minimum. Base swaps check simulation evidence when available.
Bungee receives the tank address without a provider-specific source log requirement. Quotes expire
after at most 90 seconds for conversions and five minutes for transfers.
For native-fee batches the worker rebuilds calls from the stored quote and
uses the existing atomic swap or Bankr executor. A failed batch never falls
back to sequential submission. Token-paid submissions use the fee-token path.
activity.ts reconciles recent history against Base USDC receipt logs.

refillPreference.ts reads the device-wide USD minimum, falling back to the
legacy small-refill flag for existing wallets. The UI and worker share the
same cent precision. A changed minimum requires a fresh quote.
refillReview.ts binds a supported mainnet request to a quote valid for at most 60 seconds.
Refills cover the maximum gas shortfall rounded up to cents, subject to the
chosen minimum, even when the original account could pay without a refill.
Cross-chain relayPolicy.ts and relayTypes.ts reconstruct the Relay settlement order,
deposit calldata, proxy authorization and USDC permit. The proxy's residual
refund address is the solver. The order's Base refund must go to the tank,
and any destination native or USDC refund must go to the original account. relay.ts prices via
the server and submits directly to Relay. refillJob.ts holds a session-only
checkpoint and reuses localExecution.ts for the original call. While approval
is live, a worker timer rechecks pending delivery every 0.6–4 seconds. The
30-second alarm recovers interrupted checks. Neither path replays a permit
or extends a reviewed quote. After delivery, refillReview.ts distinguishes
read failures and stale lower nonces or balances from permanent mismatches.
Only the former retry within the approval window, before broadcast. A paused send keeps its validation error and
is distinct from a failed refill. refillKey.ts
defines the alarm and journal key shared with history and withdrawals.

Relay chooses the Base swap target and calldata. The wallet trusts that route.
baseQuote.ts reconstructs the Base USDC approval and binds Permit2 to the tank and
recipient. baseRefill.ts batches the exact approval and payout through
Pimlico, verifies the EntryPoint event and reconciles the debit. Recovery
can update history after session loss without resubmitting either operation.

preSigned.ts signs local calls, including reviewed EIP-7702 setup and each
sequential swap leg, before initiating the refill. The worker reconstructs
the approved envelopes, recovers the signer and hands the original executors
a one-use adapter that can only broadcast those exact bytes in order.
For single sends and later swap legs, the adapter retries unavailable or
lagging pending nonce reads before invoking the effect callback. It releases
the wallet lock during backoff, rechecks the deadline and checkpoint on each
attempt, and never retries a broadcast.
hardware.ts reuses the raw device signer for single EIP-1559 requests before
funding. The worker verifies the reviewed bytes and signer again at delivery.
Only the session job holds signed bytes. Its broadcasting checkpoint removes
them before the raw RPC send. Hardware never needs a local private key.

refillJournal.ts records public settlement references and amount limits
in local storage under a per-tank key. refillSettlement.ts validates receipts,
refunds and native delivery independently of current spendability.
restoreResult.ts restores saved hashes to pending result routes without
replaying a transaction. Pending ERC-5792 statuses retain the submitted hash
and chain even after the tank becomes available. Receipt completion and
startup reconcile these records against terminal Activity. Public authorization nonces and deadlines allow
finalized Base reads to distinguish expired unused permits. A Base refill also
retains the EntryPoint nonce so withdrawalRecovery.ts can locate a missing
receipt after finality. The same UserOperation, paymaster and debit checks
apply to the recovered receipt. detachedRefill.ts can reconcile Activity
after a browser restart without recreating an approval. The session job
survives lock. A submitted refill can finish without vault access until
the earlier of two minutes or the route deadline. The wallet enforces
this deadline locally. Locking does not cancel a signed transaction.
Expired or missing approvals cannot be signed again during recovery.

groupReview.ts resolves the stored bundle or locked swap, binds its calls
and delegation to the quote, and caps execution at the route deadline.
groupExecution.ts uses the existing single and atomic signers, preserves
swap and bridge history, and routes failures to the original bundle or
split call. Group approvals never survive browser shutdown.

sequence.ts attempts to simulate ordered calls before and after funding. The direct
swap executor reserves consecutive nonces and waits for each prerequisite
receipt. A checkpoint distinguishes interrupted sends from unsent steps.
crossDapp.ts consumes the reviewed draft, checks all source permissions and
uses the existing atomic sender and result delivery for the original batch.

bridgeRefund.ts checks a reported refund on the original chain using the
refund receipt and the original payer and input asset. ERC-20 amounts use net
Transfer logs. Native returns use transaction value or a bounded call trace.
Missing evidence stays unverified. A refund never credits the tank.
