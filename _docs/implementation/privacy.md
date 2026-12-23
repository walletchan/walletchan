# Private Home and Privacy Pools

### Public/private home boundary

The unlocked home has one persisted presentation mode, `walletHomeModeV1`,
with fail-safe `public` fallback. `App.tsx` renders the `WalletModeToggle`
inside the balance heading: below the account selector in Public and at the
same position in Private. Public mode retains the active-account selector,
account portfolio/chart, positions, public assets, public Activity,
connected-app dock, and normal Send/Swap actions. Private mode deliberately
removes those account-scoped surfaces and replaces them with
`app/home/PrivatePortfolioHome.tsx`: the wallet-wide Privacy Pools USD/ETH
balance, its encrypted chart, separate `Shield` and `Unshield` actions, one
Shielded ETH asset row, and privacy-only Activity. Dapps and provider account routing
remain public-account scoped regardless of the visible mode.
The Firefox build currently exposes Public mode only: the home-mode hook
coerces persisted or requested Private mode back to `public`, while the renderer
hides both the mode toggle and the public-home Shield quick action. Chromium
builds retain the complete Public/Private switch and Shield entry point.
Private Assets deliberately omits native ETH and every other public-account
holding; the mode has no selected-account balance concept and does not receive
the active public address.
The heading uses the compact, non-wrapping label `Private Balance`; its
hover/focus help clarifies that the Privacy Pools total is not tied to any
single account.

The mode control is a tooltip-free, 28px amber-selected two-state pill on the
normal Warm Midnight base canvas. Private does not repaint the page or introduce a
parallel button style: its two actions reuse the same icon, 40px action tile,
type, hover, and pressed treatment as the public home actions. Its headline
USD value and chart represent only ASP-cleared `readyBalanceWei`; a locally
reserved `withdrawal_pending` commitment remains in this displayed total until
its withdrawal confirms, while `maxPrivateSendWei` excludes it so it cannot be
spent twice. Compact subcopy separates the shielded amount from amber
`pendingBalanceWei` processing under the compliance check.
After an authenticated read, the background keeps one bounded, aggregate-only
private portfolio view in session storage: ready/pending/recoverable totals and
the already-released chart series. Automatic auth expiry removes every signing,
proof, note, and privacy-key capability but does not blank this read-only view,
so Private mode behaves like the public portfolio while an existing browser
session remains open. The renderer also retains the last parsed aggregate and
series in module memory across Private Home, Shield, and Unshield remounts.
Returning Home paints that verified value and chart synchronously; it does not
restart a sync solely because navigation changed. Explicit operation refreshes,
transaction-history broadcasts, and pending-operation timers replace the
snapshot in the background without re-entering a skeleton state. The shared
chart likewise initializes supplied private snapshots on its first render,
while its public-address storage path remains unchanged. A wallet-lock broadcast
clears the renderer copy. Explicit lock, browser shutdown, wallet reset, and Shield
recovery replacement clear the view cache. If no released session view exists,
the locked read still derives only confirmed and ASP-pending totals from the
sanitized public Shield operation records that drive Activity. The cache never
contains a commitment, note linkage, depositor, proof, key, or recovery data;
Unshield and public recovery remain master-authorized background operations.

Choosing Private also sends a fire-and-forget, wallet-UI-only
`privacyEnsureInitialized` request. The mode transition never waits for setup
and never receives secret material. The background performs the existing
master-authorized, custody-account-gated, idempotent initialization; the Shield
screen keeps its status and Retry request as the visible fallback.

Shielded ETH is therefore not injected into public Holdings, low-value groups,
network totals, generic Send, or generic Swap. The private home owns its single
asset identity and exposes only Shield, Unshield, and Activity. Private Activity
ignores the selected public address and includes exact-bound Shield/public
recovery transactions plus sanitized relay- and receiver-paid withdrawals
across the one local privacy identity. Public Activity remains signer-scoped:
every real transaction initiated by the selected account also appears there,
including Shield, single or batch public exit, and receiver-paid Unshield.
Relayed Unshield has no user-account transaction and remains Private-only.
Private Home owns its selected Assets/Activity tab above Shield-screen and
confirmation remounts. A successful Shield deposit or public recovery selects
and persists Private wallet mode with its Activity tab selected, including the
popup path that closes after confirmation. A rejected prompt preserves the
current mode and tab and is omitted from Private Activity. Receiver-paid Unshield
keeps its internal rejected operation long enough to release the claimed private
commitment, but the public operation-list projection excludes that explicit
wallet-rejected, hashless record. Other definite submission failures remain visible
for diagnosis, and ambiguous broadcasts remain pending for reconciliation. Every
exact WalletChan Shield origin uses the shared privacy mark; the public recovery
confirmation is presented concisely as `Shield Recovery`.

`privacyListShieldOperations` also returns an eight-day, at-most-hourly private
USD series. `chrome/privacy/portfolioHistory/` stores each balance/price point
in `walletchan-privacy-portfolio-v1` using fresh-IV AES-GCM under the dedicated
privacy key with header-bound AAD; only timestamp and record/key identifiers
are public storage metadata. Balance changes create an immediate point, hourly
reads refresh price, and the store retains at most 193 records. Reset and phrase
replacement delete the database. The renderer receives only bounded decrypted
`{timestamp,totalValueUsd}` points after the background verifies the current
privacy vault/key binding. Ready-balance changes create the immediate points;
processing deposits do not increase the headline or chart until ASP clearance.
Every durable encrypted commitment mutation broadcasts the payload-free
`privacyPortfolioUpdated` invalidation. Open Private Home surfaces debounce the
signal and reload the aggregate and chart directly, so ASP-cleared Shields and
both direct and relayed successful Unshields update Assets without depending on
a public transaction-history event or manual refresh.
The most recently released bounded series is mirrored into
`chrome.storage.session.privacyPortfolioViewV1` with the aggregate portfolio so
automatic auth expiry can keep rendering it without decrypting this database.

### Shield initialization boundary

`components/ShieldView.tsx` is the stable lazy-route facade for the
`components/Shield/` feature domain. The build-profile renderer routes Shield,
Unshield, and deposit status to focused feature screens. Privacy Pools v1
has no in-pool transfer, so Private mode does not expose a duplicate Send route. Entering
Private mode starts the wallet-UI-only `privacyEnsureInitialized` request in
the background; the Shield screen repeats it to expose bounded status and Retry.
The Private Home action rail exposes three equal actions: `Shield`, `Unshield`,
and `Deposits`. Deposits opens the existing master-authorized, account-grouped
public-exit deposit selector directly, including its same-account 2–8 deposit
batch selection. Privacy Pools recovery remains available through the global
Settings screen and is not duplicated in this action rail. The Deposits
shortcut introduces no new message route or signing path.

The background
idempotently creates a separate encrypted Privacy Pools recovery phrase when a
live password or fresh biometric master session and custody account are
present, then returns only `ready` or a bounded action-required error. Existing
biometric factors that predate Shield create an empty passkey-only privacy-vault
scaffold during their next successful assertion; the first eligible Private-mode
entry fills its
encrypted recovery phrase without asking for the main password. Healthy
initialization adds no dashboard row; failures reuse the compact action-status
line with Retry. Ordinary Shield routes never receive phrases, keys, encrypted
records, or prover data. Settings -> Shield Recovery is the sole explicit
plaintext-release surface. Its entry screen offers separate backup and restore
paths. Backup requires the current main password, returns the phrase only to
the trusted top-level extension document, starts concealed behind an explicit
visibility control, marks the exact vault revision as backed up, and clears
renderer state when the leaf closes.

The restore path requires the current phrase to be revealed first, shows the
aggregate Shield balance at risk, and requires two explicit loss
acknowledgements before accepting a replacement. The background validates
BIP-39 and exact revision-bound backup proof before changing storage, repeats
master authorization after asynchronous work, encrypts a new vault revision,
preserves the existing key capability, and resets only rebuildable Privacy
Pools databases. The Settings renderer starts a bounded active-chain rescan only
after restore succeeds; abandoning the flow or submitting an invalid phrase
leaves the prior encrypted phrase untouched. A biometric-only compatibility vault can add its
missing main-password wrapper from the live fresh passkey capability plus the
explicitly verified password. `privacyRecoveryBackup` V3 adds a random reveal ID and a
confirmation flag to V2's privacy key ID, vault revision and verification time.
V1 and V2 remain readable. V1 cannot authorize replacement. Neither legacy
format proves an explicit backup. Finish backup requires the saved-words checkbox
and acknowledges the reveal by ID under the wallet-secret lock. Restore also confirms backup.
Home checks local submitted or uncertain deposits and the remaining confirmed
balance (including ASP review) only for unconfirmed identities. Its banner
opens the password-gated backup screen directly. Reveal alone still satisfies
the existing reset and replacement marker checks.

Pressing Shield opens the inline amount form immediately, without blocking on
deployment reads or a fixed proof self-test. `hooks/useShieldQuote.ts` debounces
exact Shielded ETH input at or above the active manifest's onchain minimum (`0.001 ETH`
on Sepolia, `0.01 ETH` on mainnet) and sends wallet-UI-only
`privacyQuoteShield` with the current
`{ accountId, accountAddress, accountType }` snapshot. `privacy/deposit/quote.ts`
resolves that exact stored account, rejects impersonators, and supports Bankr,
private-key, seed-phrase, Ledger, and Trezor public addresses. `quoteClient.ts` uses the same
bounded active-chain transport to read the public balance, estimate the standard fee
tier, and simulate the pinned Entrypoint `deposit(uint256)` call with the
canonical gross value that produces the entered shielded amount after fees,
plus a fresh throwaway public precommitment. Before estimating, it rejects a public
balance below the profile minimum with `balance-below-minimum`, or below the
gross deposit with `insufficient-funds`; Viem insufficient-gas
errors use the same bounded code. Shield displays an insufficient ETH message
on two lines with the active profile minimum only when the balance is below
that minimum. Otherwise it displays `Insufficient ETH balance for amount + gas.`,
including quotes whose amount plus gas exceeds the balance. Other RPC failures retain
`quote-unavailable`. The pure policy applies the active
manifest's onchain vetting fee on top of the entered amount (1% Sepolia, 0.5%
mainnet),
the existing 20% gas-limit buffer,
total-required check, and gas-aware net Max. At a one-wei fee-rounding
ambiguity, the balance-aware Max quote pins the exact available gross value
rather than the context-free upper value, so Max/100% consumes the complete
post-gas balance. Entering `0.01 ETH` on mainnet
therefore creates exactly `0.01 ETH` of Shielded ETH; the quote shows the
`0.000050251256281407 ETH` fee, while the normal transaction review shows the
chosen shielded amount and `0.010050251256281407 ETH` gross wallet debit without
a redundant fee row. Network names, explorer links, private Activity filtering,
recovery scan copy, and all Shield progress copy derive from the compile-time
deployment profile (or the transaction's pinned chain name for history). It deliberately does not adopt the
official website's app-only `1 ETH` preference; amounts are limited only by
valid `uint256` input and the source balance after gas. All returned integers
are decimal strings. No privacy phrase, derived commitment, signer, pending
transaction, operation storage, confirmation control, or submission function
is reachable from this route.

The final durable preparation resolves a user-configured active-chain RPC or
WalletChan's immutable known-chain default, reads the 14 fixed deployment
fields in JSON-RPC batches capped at three requests, and verifies the exact
chain, proxy/implementation, pool, scope, asset, verifiers, configuration, and
runtime bytecode fingerprints before it can persist or queue anything. The
packaged fixed-proof readiness check remains available as a trusted diagnostic
route but is not part of the user-facing Shield interaction.

The amount panel's single `Continue` action sends
`privacyPrepareShieldReview` with the public gross value pinned by the accepted
quote. This separate background path requires a live
password or fresh biometric master session, then holds the wallet-secret lock
while it rechecks the auth epoch, re-pins the exact stored account, decrypts
the Privacy Pools recovery phrase, and derives a disposable deposit
precommitment at the reserved final uint32 derivation index. It ABI-encodes the
pinned Entrypoint `deposit(uint256)` call and
independently decodes the exact selector, one-word argument, source,
destination, chain, transaction value, and fee math. The internal review type
is explicitly `submittable: false`; the router strips calldata and commitment
material and returns only the public account, gross amount, protocol fee,
shielded amount, and destination tuple. No storage
write, pending request, signature, confirmation route, or RPC submission occurs.

The review's `Confirm details` action sends `privacyPrepareShield` with a
renderer-stable UUID and the same public gross quote pin. The background
repeats the live deployment, quote,
master-epoch, exact stored-account, and dedicated privacy-key checks, and
derives a distinct durable index. A fresh matching biometric master session can
prepare this operation without first adding a main-password wrapper; plaintext
recovery reveal remains explicitly main-password-gated. Under the wallet-secret
lock it encrypts the real deposit index, precommitment, and exact calldata with
the dedicated privacy key. `privacy/operations/repository.ts`
then atomically advances `nextDepositIndex` and adds the operation in the
active profile's IndexedDB (`walletchan-privacy-v1` on Sepolia,
`walletchan-privacy-mainnet-v1` on mainnet). The request UUID is the sole
idempotency identity: retrying it returns the exact durable operation, while a
fresh UUID always reserves a distinct index even when the account and amount
match an operation awaiting confirmation, submission, receipt indexing, or
ASP review. The stored account/amount key remains validation metadata only. After a
rejection is durably marked and its
pending transaction is removed, WalletChan deletes the encrypted rejected
operation while keeping `nextDepositIndex` advanced; activity reads hide
rejected attempts. Startup removes any orphaned pending prompt before
pruning rejected rows left by older builds. A retry finds and account-validates that exact durable
operation before another deployment/quote RPC pass. Only the sanitized public
summary is returned. The background then creates a trusted, pinned normal
WalletChan transaction request without repeating deployment verification;
durable preparation already verified it, and the eventual Confirm authority
gate verifies it again before signing or submission. The pending-request
runtime event immediately updates the open renderer's in-memory queue, while
the subsequent `chrome.storage.local` change remains authoritative. This
prevents a fast Review → Back → Shield sequence from missing the saved request
and starting preparation again. Private-key, seed-phrase, Ledger, and Trezor
accounts repeat the encrypted intent, account, deployment, and master-epoch
checks at confirmation and immediately before raw RPC publication. Ledger and
Trezor retain the pending request throughout hardware approval and cross the
privacy effect boundary only after the recovered device signature and final
account/origin authorization pass. Sepolia development builds reject Bankr
before a prompt.
Production mainnet builds admit Bankr through the ordinary account-pinned
Bankr confirmation path, perform the same privacy authorization before pending
request removal, and begin the encrypted privacy effect before Bankr's
irreversible submit boundary. Receipt polling verifies the exact ETH-pool
`Deposited` event; bounded pool-log sync and encrypted phrase rescan can rebuild
the same commitment after UI/service-worker restart or disposable cache loss.

`privacySyncShield` first materializes already-indexed deposits and resumes
Unshield/ragequit receipt recovery before any event or ASP request can fail.
It then advances the public event checkpoint, matches deposit precommitments,
and, only when the safe event cache is current, rebuilds every known local
lineage through all matching `Withdrawn` and `Ragequit` events. A second
materialization/receipt pass runs before ASP eligibility refresh. This ordering
prevents an ASP outage or malformed duplicate from blocking a confirmed
receiver-paid receipt, and prevents a fresh mainnet-history backfill from
holding a known approved deposit in the compliance-pending state. Local
materialization runs before ASP transport. The public-withdrawal
choice may use the exact account-bound indexed operation while that local
commit is catching up, and `privacyPrepareRagequit` repeats materialization
before proof preparation. A pending Shield transaction's `Cancel Shielding and
Withdraw?` entry carries its exact operation ID and net Shielded ETH amount into
Unshield. The renderer prefills that exact amount and keeps the matching public
exit primary even when unrelated ready private funds exist; the background
accepts the operation ID only as a selector and binds it back to the encrypted
commitment's `sourceOperationId` before proof preparation. It then verifies
strict ASP responses by matching the association root to
`Entrypoint.latestRoot()` exactly and accepting the state root only when it is
the pool's current root or one of the other 63 roots retained in the deployed
64-slot circular history. This mirrors the withdrawal contract: association
roots are latest-only, while state proofs may use any still-known pool root.

ASP tree refresh follows a root-driven snapshot policy: one public snapshot per
compiled deployment is retained for the service-worker lifetime. Every refresh
reads the ASP root pair first; unchanged roots reuse immutable leaves and
verified membership sets. Concurrent loads share one job. A changed root pair
fetches and strictly validates new leaves, computes both LeanIMT roots once in
the existing nonce-bound offscreen worker, and checks a second ASP root read
before publishing the snapshot. Hashing receives public leaves only, never
privacy keys or lineage secrets. Every use independently re-reads current
onchain authority; cached data cannot retain an obsolete latest-only ASP root
or a state root that aged out of the 64-slot history. Cached identity-bound
membership sets avoid rebuilding both trees for every approved Shield and its
subsequent local-lineage check. Direct and relayed Unshield share this loader
and retain their own proof and final-submission root checks.

The extension and website share strict leaf validation and resource budgets in
`packages/shared/src/privacy/aspPolicy.ts`: 100,000 unique, canonical nonzero
field elements per tree, with a 16,500,000-byte streaming download ceiling
covering two maximum-size trees. These are operational limits, not protocol
capacities; root mismatch, oversized input, transport/worker failure, or an
incoherent snapshot fails closed. The cache contains public pool data only,
uses no persisted key, and is rebuilt after MV3 restart. Incremental
`LeafInserted` state-tree indexing remains a separate storage/reorg change;
this update retains the ASP bulk snapshot transport.

The same two checks run again immediately before relayer submission. The sync
then maintains that commitment's eligibility state. The renderer sees
only aggregate ready and pending balances plus the active original depositor's
recoverable balance. `privacyPrepareUnshieldQuote`
selects the smallest sufficient ready commitment in the background and validates an
expiring, EIP-712-signed quote from the pinned relayer set. While the relay
method remains selected, the review schedules one renderer request for a fresh
quote at the accepted quote's expiry; switching back from a direct method also
refreshes an already-expired relay quote immediately. The transition is shown
as a non-interactive refreshing state, while bounded transport or validation
failures retain the existing explicit retry path. If no quote fits the
Entrypoint's `maxRelayFeeBPS`, the relayer client still completes every other
signature, recipient, asset, amount, expiry, gas, and fee-data check, then
returns the cheapest verified over-cap quote as a bounded
`relay-fee-cap-exceeded` warning. The router exposes only relay name, quoted
BPS, and the pinned onchain maximum; it creates and stores no Unshield
operation. The renderer keeps the amount/address entry screen stable and shows
the diagnostic only on the fresh Unshield review instead of the misleading
generic quote-unavailable error. For Unshield, that warning opts a `private_ready`
commitment into the existing original-depositor ragequit selector so the user
can explicitly withdraw publicly from review.

The review also offers `Receiver pays gas` when the recipient resolves to an
exact WalletChan signing account. `privacyPrepareDirectUnshield` accepts that
account snapshot only for this direct route, requires recipient and signer to
be the same address, derives and locally verifies the withdrawal proof with
`processooor = recipient` and empty context data, encodes the ETH-pool
`withdraw` call, and simulates that exact calldata from the receiving account.
It proceeds only when the account has enough native ETH for the buffered gas
estimate. The encrypted intent claims the commitment before it queues a normal
account-pinned transaction confirmation; queue failure compensates by releasing
the claim. Confirmation and the irreversible submit boundary recheck the exact
account, calldata, roots, privacy authorization epoch, and deployment. Bankr,
private-key, seed-phrase, Ledger, and Trezor accounts then reuse their existing signing
paths; impersonators are rejected, and explicit Sepolia builds reject Bankr
mutation.
ASP refresh decisions are revision-and-status compare-and-set writes. A refresh
that began from an older `private_ready` snapshot cannot overwrite a newer
`withdrawal_pending` Unshield claim while the normal confirmation is open.
That local reservation does not lower the private headline or write a chart
point. Explicit wallet rejection restores the claim, removes any legacy chart
point written during its reservation window, invalidates the renderer snapshot,
and remains excluded from the public Activity projection. Hashless rejection
must not be reclassified by interrupted-submission recovery.
Receipt reconciliation expects the recipient as `processooor` and applies the
same spent-nullifier/replacement-commitment transition as relayed withdrawal.
Relay, receiver-paid, and public-exit preparation all derive the selected
note's current nullifier and read the pool's `nullifierHashes` mapping before
proof work and again at the final local claim boundary. A spent note or an RPC
that cannot prove spendability fails closed as `balance-syncing`; it is never
collapsed into the generic receiver-paid availability error.

The compact recovery row opens `privacyPreviewRagequit`, a read-only,
master-authorized list of every currently ragequittable whole commitment. Each
bounded row contains only an opaque commitment-record ID, local timestamp,
exact current amount, original amount, already-unshielded amount/count, and
original account/source-operation binding. The Public exit row keeps the
remaining amount primary and renders the original/consumed values as muted
history only for a partially consumed deposit. It does
not prove, persist a recovery intent, claim a commitment, or queue a
transaction. The dedicated Public exit review groups deposits by original
account and uses checkboxes for exact whole commitments. Once a group has a
selection, other account groups stay unavailable until it is cleared because
ragequit executes as the original depositor. One selection calls
`privacyPrepareRagequit` and retains the normal transaction request. Two to
eight selections call `privacyPrepareRagequitBatch`; the background rejects
empty, duplicate, mixed-account, stale, or amount-drifted selections and queues
one immutable atomic batch confirmation. Local private-key and seed-phrase
accounts use the existing EIP-7702/ERC-7821 sign-once path; production Bankr
uses its existing atomic batch submission path. Ledger uses the normal
single-transaction path and the review limits a Ledger selection to one
commitment because Ledger does not support WalletChan's EIP-7702/ERC-5792
atomic batch path; the background independently rejects a Ledger batch. Only
the acknowledged final action has proof, claim, persistence, or transaction
side effects.
There is deliberately no fee override because `Entrypoint.relay` reverts above
the onchain maximum. `privacyExecuteUnshield`
rechecks the quote economics, recipient, roots, state and ASP membership,
generates and locally verifies the withdrawal proof, validates all public
signals, persists the effect transition, and only then submits to the relayer.
Receipt/nullifier reconciliation applies the exact replacement commitment for
both partial and full withdrawal. The aggregate `readyBalanceWei` may span
several encrypted commitments and continues to include a locally reserved
commitment until onchain confirmation, while `maxPrivateSendWei` is the largest
single unreserved ready commitment. The withdrawal circuit consumes exactly one commitment per
proof, so Unshield presents these as `Total ready` and `Max` instead of implying
that the maximum is the user's whole balance. If the total is larger, an info
popover explains that subsequent withdrawals can consume the remaining
commitments. Receipt polling does not require unlock: it
binds the public Withdrawn event's amount and Entrypoint processooor to the
durable Unshield summary and may record `public_confirmed` while the privacy key
is cold. The encrypted spent-nullifier/replacement-commitment check and
`private_balance_updated` transition resume only after authentication.
Commitments are canonicalized by the immutable deposit lineage (profile/pool,
deposit transaction and index, label, and precommitment), not by a mutable
commitment hash. The highest verified withdrawal index is the only live note;
older records are quarantined as spent, same-index commitment forks fail
closed, and Shield materialization refuses to recreate an index-zero note once
that source operation or lineage already exists. Aggregate balance, largest
note, Unshield selection, public exit, ASP refresh, and account-removal safety
all consume that canonical view. A fully current event sync can recreate a
missing replacement note while preserving its source Shield operation ID.
The event scanner requests at most 1,000 inclusive blocks per `eth_getLogs`
page so the default public RPC is never probed with an unsupported range. A
page is retried smaller only for an explicit JSON-RPC range-limit response;
HTTP 429 and other transport failures defer the batch without a retry burst.
Each successful page atomically advances the public-event checkpoint. A sync run
remains capped at 64 pages. Normal receipt-complete Private Home sync does not
start this global history scan; it is a fallback only while a Shield operation
is `awaiting_event`, and a `partial` response schedules its next bounded batch.
Public Exit preview projects the authenticated local commitment set without
starting that backfill. A fallback transport failure is reported as
`unavailable` but does not block local receipt recovery, ASP refresh, portfolio
reads, or Public Exit preview. The final Public Exit preparation still checks
the selected current nullifier onchain before proving and again inside the
locked claim boundary.

While a confirmed, indexed commitment is awaiting ASP review, requires Proof
of Association, is declined or removed, or cannot be classified because the
ASP transport/root is unavailable, the dashboard shows one compact
public-withdrawal card. A successful label query may omit a newly confirmed
deposit until the ASP indexer sees it; this remains ordinary `awaiting_asp`
instead of being misclassified as an outage. A transport, invalid-response,
binding, or local root-verification failure becomes the internal retryable
`asp_unavailable` operation state; `poi_required`
becomes the distinct `asp_poi_required` action state instead of masquerading
as ordinary compliance queueing. A previously verified `private_ready`
commitment is not downgraded merely because a later ASP refresh is temporarily
unavailable. Both `awaiting_asp` and temporary `asp_unavailable` states use the
same simple `Compliance check pending` renderer copy and progress treatment;
the distinction remains available to background retry policy and diagnostics.
ASP console diagnostics contain only controlled phase names, aggregate counts,
and review-status counts—never labels, commitments, transaction hashes,
accounts, or amounts. The user
can keep waiting for private Unshield or return the commitment to its exact
original depositor immediately. The unavailable state is derived from the
exact local commitment lineage and never treats an unverified remote response
as approval.
`privacyPreviewRagequit` requires a live master session and returns every
current ragequittable whole commitment as a bounded opaque ID/timestamp/amount
plus original-account/source binding. It has no proof, recovery-intent
persistence, claim, pending request, or transaction effect. The router first
advances the bounded event cache, reconciles a fully current partial-withdrawal
lineage, and materializes indexed encrypted state so the displayed remainder
is current. A valid lookup with no current eligible commitments returns an
empty successful collection so Deposits can render `No active deposits`;
authorization, storage, and lookup failures remain explicit retryable errors.
`privacyPrepareRagequit` requires the same live master session
and control of the exact original depositor. It repeats the selected commitment
ID, reviewed amount, and source binding before any mutation. When transaction details supplies
a source Shield operation, recovery selects only its exact encrypted commitment
and fails closed instead of falling back to another deposit. It derives the current secrets even
after partial withdrawals, locally proves/verifies the four commitment signals,
and binds them in circuit order as commitment hash,
`Poseidon(nullifier)`, value, and label. The distinct deposit precommitment is
`Poseidon(nullifier, secret)` and is never substituted for the spent-nullifier
signal,
encrypts the operation, claims the commitment, and queues a trusted normal
transaction to the pinned ETH pool. Rejection/revert releases a pre-effect
claim; success requires the exact `Ragequit` event before the encrypted balance
becomes recovered and its source Shield activity becomes the terminal
`ragequit_recovered`/`Withdrawn publicly` state. `privacyListShieldOperations`
omits user-cancelled recovery prompts from Activity and returns only bounded public
projections of Shield, Unshield, recovery, and aggregate portfolio state.
`privacyPrepareRagequitBatch` applies the same checks to two through eight
whole commitments sharing one exact account/address/type. Every encrypted
operation binds the common batch ID in AES-GCM AAD. The pending batch stores the
canonical operation-ID/call order, is non-editable and non-splittable, and is
revalidated immediately before the atomic effect. Rejection or pre-effect
failure releases every claim; a submitted batch gives every operation the same
transaction hash. Receipt handling decodes all Ragequit logs and requires a
one-to-one exact account/commitment/label/value match before consuming each
local balance. Restart reconciliation groups events by transaction hash rather
than overwriting multiple events from one atomic receipt.
Single and atomic public-exit transaction-history rows persist only the
versioned `{version: 1}` `privacyRagequitMeta` marker. Activity uses that marker
to keep the public onchain recovery inside Private Activity and exclude it from
Public Activity. Exact legacy origins (`WalletChan Shield`, `WalletChan Shield
Recovery`, and `WalletChan Public Exit`) provide additive compatibility for
entries written before the marker existed; arbitrary substring matches are not
accepted.
The Shielded ETH balance is the aggregate already confirmed in the pinned pool,
regardless of ASP status. It combines verified commitment records
with newly confirmed/indexing operation sidecars and de-duplicates them by
source operation. A separate aggregate contains only the portion still awaiting
the ASP check; the renderer distinguishes total confirmed, ready, and pending
ETH, while relayed Unshield availability uses only the locally verified
`private_ready` balance. The private home renders this identity as its sole
asset; public portfolio and transfer models never receive it.
While Shield remains mounted, `useShieldOperations` reacts to matching
`txHistoryUpdated` events after the receipt mirror has settled, reloads before
and after the bounded `privacySyncShield` pass, retries active confirmation or
indexing state every 10 seconds, and checks ASP-pending, retrying, and
Proof-of-Association states at a restrained two-minute cadence. The screen
also consumes a lifecycle update immediately when it arrives during a
long-running mainnet event scan, so it advances without a close/reopen cycle
and without continuously hammering the configured RPC or ASP.
When no WalletChan view is mounted, a one-shot two-minute MV3 alarm wakes the
service worker only while a Shield operation remains `awaiting_asp`,
`asp_unavailable`, or `asp_poi_required`. The worker may restore an eligible
browser session, but it does not require one to verify the public operation
binding, ASP label membership, commitment membership, association root, and
known pool state root. That locked-safe verification advances the durable
operation to `asp_approved`; the first atomic transition emits one native
browser notification with generic copy and no amount, account, chain, label,
commitment, or other Shield metadata. Secret-derived lineage verification and
commitment materialization remain separate and advance `asp_approved` to
`private_ready` only with the authenticated privacy key. The alarm clears once
no public compliance work remains; a later unlock/screen sync performs the
private-ready reconciliation without weakening the public verification.
The same durable deposit state
is projected onto the matching normal `txHistory` row
after an exact operation/transaction/account/chain/value binding check. The
projection contains only operation ID, gross and net public amounts, lifecycle
state, and update time. Main wallet Activity renders `Shield ETH`, the amount as
a positive green addition to the private balance,
plain-language stage copy, and an unsegmented compliance indicator once the
deposit is confirmed onchain. The indicator uses the normal transaction's
`completedAt` receipt time against a one-hour estimate, reaches 90% after 54
minutes, and remains there until the public state becomes `asp_approved`; it
never presents the estimate as a completion guarantee.
Pending Activity uses one full-width `Compliance check pending` status row,
without a duplicate context label, while transaction details use
`Compliance check` with the existing pending spinner and show `Confirmed` only
after approval. The pending details header and status card share the review
surface's one-hour hover/focus explanation. The card identifies Privacy Pools
with its locally bundled official logo so the protocol, rather than WalletChan,
is visibly attributed as the check provider. A centered
`Cancel Shielding and Withdraw?` action remains available for every
publicly recoverable ASP state and navigates to the existing Unshield screen; it
does not submit a recovery or withdrawal from transaction details. Activity
continues opening the existing active-chain transaction-details screen, where
the same lifecycle projection is shown with the ordinary receipt data.
Sanitized relay- and receiver-paid withdrawals are merged as Unshield rows into
the private dated Activity list. Receiver-paid preparation publishes the
durable `awaiting_wallet_confirmation` operation into the renderer portfolio
snapshot before opening normal account-pinned transaction confirmation. That
lets the existing transaction-history broadcasts reload its Processing,
onchain-confirming, explorer-link, and terminal receipt states without a screen
remount. Receiver-paid submission distinguishes a definite pre-publication or
rejected submission from an ambiguous remote outcome: definite failures release
the claimed commitment and become retryable with `submission-failed`, while an
outcome that may have crossed the broadcast boundary remains
`submission_unknown` for nullifier reconciliation. A returned transaction hash
is persisted into the Unshield operation before receipt polling begins. Startup
recovery also gives the consumed-prompt-to-submission handoff a bounded grace
period, preventing normal sync from releasing the commitment between prompt
removal and the final broadcast gate. The ordinary transaction receipt
finalizer fans the same canonical receipt into Shield, Public Exit, and
receiver-paid Unshield mirrors; the dedicated Unshield poller remains only as
restart recovery. This prevents Public Activity from reaching Confirmed while
the Private operation remains submitted. Its
signer-owned transaction-history row also remains visible in that
account's Public Activity, while Private suppresses that duplicate in favor of
the richer Unshield operation row. Recipient copy uses the shared
account/contact address-label map. A successful relayer
submission immediately navigates to Private Activity. Row selection uses the
same full-screen transaction-detail route and back-navigation grammar as normal
transactions instead of a modal, while the live detail content retains the
withdrawal's route, fee, recipient, explorer, and status data. Its primary
balance-change receipt shows the exact Shielded ETH debit flowing into the
recipient's public ETH credit, the shared resolved destination control, and
renderer-only USD equivalents. Method, protocol, relay, and fee
metadata follow in the lower summary. The terminal
`private_balance_updated` state is presented as `Confirmed`. One private-home operation subscription updates
the balance, asset, chart, eligibility, withdrawal, and recovery presentation.
The submitted public withdrawal projection is written into the renderer memory
snapshot before navigation, and active withdrawal states reuse the existing
10-second sync cadence. This preserves the cached balance/chart while making
the submitted row and its live detail status visible immediately.

The Shield renderer uses a fixed Swap-style deposit grammar without internal
mode tabs. Its source field reuses Send's in-field ETH/USD switch when the
encrypted private-portfolio price read has a current ETH price. USD remains a
renderer-only denomination: the quote, review, durable operation, slider, and
transaction paths receive canonical ETH/wei. Recoverable form and operation
errors sit in one full-width row below the route metadata instead of competing
with the source balance. `Review shield` prepares
the bounded review and then queues the durable operation so the existing normal
transaction request is the single deposit review/confirmation. Its request
details identify the Privacy Pools route and a one-hour estimated compliance
time; the adjacent hover/focus popover explains that the check can take longer
and that public exit remains available. Backing out of
that normal confirmation leaves it pending; the next Shield entry reopens the
newest exact trusted Shield request instead of preparing another operation.
The background idempotency path likewise re-announces an exact stored pending
request without another deployment RPC read, while the eventual Confirm path
still repeats deployment and master-authorization checks before signing.
Standalone Unshield reuses Send's recipient/contact/ENS/contract-warning
controller but remains the sole v1 withdrawal surface. It starts with an empty
recipient and requires an explicit address/contact choice. Its entry screen
contains only the Shielded ETH amount and boxed `Receive at` destination.
Only this Unshield recipient chooser exposes a header Add account action. The
existing creation/import flow stays inside the mounted withdrawal composition:
Back restores the chooser and successful completion selects the exact returned
account address while the account-list broadcast refreshes its wallet row. The
row is then scrolled into view once, using instant movement when reduced motion
is preferred.
`Review unshield` opens the quote state on a separate screen, where exact from
and receiver amounts plus renderer-only USD equivalents appear once in the
outcome card. The entry amount field uses the same current private-portfolio
ETH price for a read-only USD equivalent without changing wei validation.
Request details starts
with a `Withdrawal method` selector. `Private relay` shows the quoted relay fee
as percentage plus ETH/USD value, immediately followed by a live Number Flow
`m:ss` expiry countdown, then relay identity, network, route, and privacy warnings.
`Receiver pays gas` shows full receiver proceeds,
no relay fee, the paying account, and the exact gas estimate once prepared,
plus a warning that the receiver publicly submits and receives the transaction.
The method sheet pairs those choices with radio-tower, fuel, and shield-off
marks so relay, gas payment, and public ragequit remain quickly distinguishable.
When the recipient exactly matches an original depositor with a recoverable
commitment, the selector also exposes `Public withdraw`; its subtext explicitly
names ragequit, whole-deposit exit, and public depositor linkage before opening
the existing recovery preview/review flow. An over-cap quote turns the relay
fee row semantic error red, adds the active contract limit, and keeps any
public-exit alternative in the sticky decision bar immediately above Back and
the amber `Check relay again` action. Signed quotes whose gas-derived fee reaches or
exceeds the withdrawal amount still take this bounded fee-cap diagnostic path;
they are not collapsed into generic quote failure. If every relay is genuinely
unavailable or fails verification, Request details retains network/route
context and the same public-exit fallback remains in the sticky bar. Back
invalidates an in-flight quote generation so a
late response cannot overwrite or reopen the entry form. The final review uses
a normal `Unshield` press action. No renderer
password, biometric, or hold gesture is added; background master authorization
is still required. Unshield spends
the wallet-wide privacy identity and is not bound to the active public account
or its custody type; Bankr and
impersonator selection therefore cannot redirect or veto the withdrawal. Agent
sessions remain blocked by the same master-authorization boundary. Shield and
public recovery still require an explicit internal signer: Shield presents an
active-chain source-account picker and public recovery resolves the exact original
depositor, without mutating the globally selected public account.
`privacyEnsureInitialized` returns a typed `auth-required` status whenever the
master/privacy capability is cold or the current session is restricted. Shield
and Unshield then replace the ambiguous operation error with an `Unlock
WalletChan to continue` action. Password and passkey success return to the same
privacy mode (and the exact transaction-selected public-exit target) and trigger
a fresh Shield sync. Public operation status observation and the background ASP
alarm remain independent of that unlock gate.

Unshield preserves that same inverse asset form even when no relayed balance is
ready. If ragequit is available, the source/outcome cards become a fixed
Shielded ETH -> active-chain ETH public-exit route to the original depositor.
Its action opens the same read-only whole-deposit review used by the secondary
fallback row; no proof or transaction request exists merely because the user
opened that review. The review states that ragequit cannot split a commitment,
shows the saved account name/avatar/address, and requires an unchecked public-
link acknowledgement before the final `Withdraw publicly` commitment. A ready
private balance keeps the relayed route primary and exposes public exit only as
a compact sticky review action when the verified relay quote exceeds the
onchain fee cap. The
editable source card validates its amount independently from the intentionally
blank recipient, and pending-deposit copy cannot replace the available-balance
state while ready funds exist.

After deployment verification, a background coordinator creates the Chrome
offscreen document with a fresh per-run nonce and sends one exact internal
message that the offscreen page accepts
only from the background service worker. The page dispatches fixed self-tests
or one exact bounded commitment/withdrawal input
to a packaged worker. The worker loads the pinned commitment/withdrawal
artifacts from the extension origin, repeats their size/SHA-256 checks, proves
the public upstream fixtures in forced single-thread mode, and verifies both
proofs locally. The UI receives only `ready` or a generic failure and reuses its
existing compact status line; proofs, public signals, fixtures, timings, and
errors stay outside the renderer. The offscreen document and worker are closed
after every bounded request so popup closure and worker restart are ordinary.
Real proof requests retry once with a newly created offscreen document before
failing. That retry is local-only and cannot repeat an RPC request, signature,
or onchain effect. The packaged runtime self-test also sends one normal fixed
commitment request through this production path and checks all four signals
against the shared primitive model instead of checking only proof validity or
the public value.
The service-worker console emits `[privacy-shield] prover` and
`[privacy-shield] public-recovery-proof` diagnostics with only a fixed stage,
proof action, retry number, and bounded failure code. It never logs proof
inputs/results, amounts, addresses, commitments, labels, or secret material.

The background Vite target aliases the official SDK root import to that pinned
package's pure `src/crypto.ts` module. The published root barrel eagerly
includes `snarkjs`/`ffjavascript`, whose Blob-worker bootstrap is invalid in an
MV3 service worker even when no proof API is called. A post-bundle boundary
fails the build if those worker markers reappear in `background.js`; proving
remains isolated to the offscreen worker target. The SDK's hashing import is
also bound to exact `poseidon-lite@0.3.0` functions for its only used input
widths, one through three. Fixed and differential vectors prove those outputs
against the official SDK while avoiding eager initialization of every wider
Poseidon parameter set whenever the service worker wakes.

The background-only `chrome/privacy/protocol/` boundary pins the official
`@0xbow/privacy-pools-core-sdk` dependency, exposes only bounded derivation and
commitment primitives, and validates a checked-in protocol manifest. Six
commitment/withdrawal circuit files live under
`public/privacy-pools/artifacts/`; `build:web` verifies their exact byte lengths
and SHA-256 hashes before copying them into the extension package, and the
runtime loader repeats those checks before releasing bytes. The artifacts are
not web-accessible resources and no remote fallback exists. The prover accepts
fixed readiness fixtures and exact bounded real commitment or withdrawal
inputs. It never receives the privacy phrase or ordinary wallet keys, makes no
network request, locally verifies every proof, and returns only the bounded
proof/signals required by the background coordinator. The ordinary readiness
route exposes only `ready` or a generic failure; a separate trusted-UI-only QA
route returns aggregate self-test timings without proof or inputs.

`privacy-prover.budgets.json` freezes one concurrent proof, package and bundle
ceilings, a 60-second first/restart self-test ceiling, and a 512 MiB Chromium
process-tree RSS-delta ceiling. `privacy-prover.distribution.json` records the
GPL-3.0-only v4 decision. Every build packages the complete GPL,
`snarkjs@0.7.5` attribution, and exact-version source directions. Release/store
targets require extension version 4.0.0 or later.

Account deletion invokes `privacy/accountSafety.ts` twice: before dapp
revocation and again inside the final account/secret mutation lock. It rejects
pending or ambiguous Shield operations, active public-recovery operations, any
unspent commitment, and identity states whose privacy key cannot be verified.
Reset first reads a public `privacyGetResetRisk` summary and requires an
explicit Shield-loss acknowledgement when any Shield data exists. Destructive
reset then deletes the vault, backup marker, and all rebuildable Privacy Pools
databases through the central reset manifest.
