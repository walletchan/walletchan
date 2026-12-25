# Safe proposals and signing

## Safe multisig accounts

Safe support is a separate authority and transaction domain under
`apps/extension/src/chrome/safe/`; a `type: "safe"` account is never passed to
Bankr, private-key, seed, impersonator, message-signing, swap-execution,
bridge, delegation, sponsored-transfer, or force-inclusion fallbacks. The staged
`VITE_SAFE_ROLLOUT_PHASE` policy can stop at `disabled`, `readOnly`,
`approvals`, `execution`, or `provider`; features absent from the central map
remain denied.

Import resolves every EVM network in Safe's live Config Service, validates
proxy runtime and singleton lineage against exact released Safe artifacts, and
reads owners, contract-owner code, threshold, nonce, modules, guard, and
fallback at one exact block. Each chain has its own configuration epoch and
capability. Contract/nested owners and unknown authority extensions remain
visible but block signing; EIP-7702 delegated EOAs remain EOA owners.
The service worker uses a generated compact projection of the pinned Safe
Deployments artifacts containing every network alias, released address, and
code hash but no unused ABI or bytecode. Deterministic tests compare that
projection with the installed official package. Safe transaction hashing uses
the exact chain-bound SafeTx EIP-712 schema for supported versions 1.3.0–1.5.0.

There is no WalletChan Safe-chain allowlist. Discovery intersects Safe's live
registry with WalletChan's shared visible-network policy: visible built-ins and
visible user-added custom networks participate by exact chain ID, while hidden
networks are skipped until the user shows them in Settings. The user's
configured RPC takes precedence; a public no-auth RPC from Safe Config is a
validated fallback. An unprefixed address scans that visible intersection, and
a numeric `<chainId>:<address>` prefix targets one visible network. Safe
documents zkSync Era as non-EVM compatible, so the EVM integration excludes
chain 324. Transaction Service paths always use EIP-55 checksum addresses
because the upstream rejects lowercase address path parameters.

Background discovery queries the Transaction Service every two minutes for
each imported Safe and chain. Worker restarts preserve the alarm. An idle Safe
gets a full on-chain configuration check once per 24 hours, or when opened if
the last check is at least two minutes old. Pending local proposals and service
entries at the current or a future nonce trigger verification on each sync.
Unexecuted alternatives at consumed nonces do not trigger verification alone.
An unavailable service does not block local or scheduled verification.
Only successful on-chain checks advance the persisted per-chain timestamp.
Configuration notifications for idle Safes can therefore lag by a day.
Approval, execution and submitted-transaction recovery retain independent checks.

The durable repositories are `safeAccounts`, `safeProposals`, and
`safeSyncState`. Proposal IDs bind chain, Safe address, and `safeTxHash`, and
records contain immutable calls/transaction fields, reviewed configuration,
validated confirmations, optional provider/WC/ERC-5792 route, and first-action
effect claims. Proposal and outer execution hashes are always distinct. Safe
Transaction Service state is coordination data: sync merges validated remote
confirmations but cannot downgrade a locally claimed, prepared, or broadcast
effect or erase its deterministic hash/signed bytes. Direct proposal
reconciliation uses the same claim-preserving merge. A worker-local active-claim
registry prevents periodic stale recovery from cancelling a live Bankr, local,
or Ledger operation; startup recovery explicitly ignores that
empty-after-restart registry so durable claims from a dead worker are still
repaired immediately. Owner approval completion merges its recovered signature
into the latest stored confirmation set under the proposal lock, preserving
approvals received during a Ledger hardware wait. Publication completion
likewise merges published markers into the current confirmation set instead of
overwriting approvals received during its network request. An opportunistic
in-memory receipt poller starts immediately after outer execution, while a dedicated
30-second Chrome alarm and every service-worker startup reconcile unresolved
executions independently of the slower Transaction Service sync. Receipt reads
keep a custom Ethereum RPC exclusive; other configurations try the selected RPC first and then WalletChan's pinned built-in/canonical
endpoints. A provider exception is never collapsed into “receipt not found”:
if every trusted endpoint fails, the durable request carries an explicit
retrying RPC warning until any endpoint responds. Safe sync also recovers stale
claims and deduplicates privacy-safe notifications. On service-worker startup,
approval claims return to a retryable local state, publication claims become
ambiguous until reconciled with the Transaction Service, and execution claims
retain any deterministic hash/signed bytes for exact-envelope reconciliation.
Idempotent local-cancellation route results are replayed so a worker shutdown
between terminal storage and provider delivery cannot strand the caller.
New wallet, injected, WalletConnect, ERC-5792, and Safe-swap drafts read only
the live Safe nonce, then reserve the lowest unused nonce at or above that
value while holding the `safeProposals` storage lock. Drafts retain the imported
version/configuration epoch and its verification block; nonce preparation does
not grant signing authority. The request screen paints before its full live
authority refresh, and approval/execution independently re-verify the exact
configuration before signing or submission. A changed configuration blocks
the draft until it is reviewed again. Cold popup/sidepanel bootstrap and unlock
load durable pending Safe proposals alongside EOA queues, and hinted single or
ERC-5792 requests also poll the Safe queue. Review navigation resolves the
proposal-pinned Safe instead of assuming the active tab account. Pending local
and service-verified records reserve their nonce; confirmed executed/replaced
evidence advances a stale local floor without reserving the old nonce. This makes concurrent
dapp intake deterministic and prevents an ordinary request from silently
becoming a same-nonce replacement. A future-nonce request enters the ordinary
draft/approval lifecycle immediately: every linked Bankr, private-key,
seed-phrase, or Ledger owner may sign and publish its confirmation before the
preceding nonce executes. Nonce ordering gates only final estimation/execution,
which still requires the proposal nonce to equal the freshly verified onchain
nonce. Released records that stored future requests as `blocked` remain
approvable and migrate into the ordinary lifecycle after their next signature.
If a competitor consumed a queued request's nonce, the proposal and its
provider/ERC-5792 route are terminalized.
An unsigned local cancellation does not consume its Safe nonce. If the same
reviewed calls are requested again at that nonce, the allocator atomically
reactivates the one cancelled `safeTxHash` identity with the new provider route
instead of rejecting its durable terminal record as a duplicate. Signed,
published, rejected-onchain, prepared, and broadcast records are never reset.
Concurrent retries remain serialized: one may reactivate the free nonce while
the next reserves the following nonce.
Selecting a Safe or opening the popup/sidepanel while one is active also sends
the trusted-UI-only `syncSafeRequests` message. It runs the same validated sync
for that exact Safe immediately; the Safe Requests header exposes the same
targeted path as a manual reload. Full and per-Safe work is serialized and
deduplicated so alarm, open, account-switch, and manual triggers cannot race.
Request review uses the trusted-UI `refreshSafeAccount` route to re-verify the
stored Safe directly through the configured RPC on the proposal's exact chain.
It does not repeat Safe discovery or require a Transaction Service info lookup,
so a transient service miss cannot misreport a deployed Safe as unavailable;
RPC or authority-verification failure still blocks signing until a fresh review
succeeds. The Safe security screen may omit the chain ID to refresh every
previously imported chain.

When the selected unsigned owner is the final confirmation at the live nonce,
private-key, seed-phrase, and Ledger owners default to a split **Sign & Execute**
action. Its dropdown retains **Sign offchain**. Bankr remains offchain-only under
the shared Safe execution policy; future nonces remain approval-only. Combined
execution uses native gas paid by that same owner, with the standard gas tier,
balance validity, and explicit overrides shown before confirmation. Existing
quorum-ready execution retains its full executor and fee-token selection.
`prepareSafeSignAndExecute` is a trusted-UI read-only route: it fully verifies
live authority and estimates an owner-sender v=1 preview with gas headroom. That
preview is never stored as a confirmation or broadcast. The effect route
`signAndExecuteSafeProposal` independently checks final-owner eligibility,
collects the normal recovered ECDSA approval through `ownerAuthorization`,
authorizes any ERC-5792 route, and estimates the actual signed envelope. It
refuses automatic execution above the reviewed gas limit, then delegates to
normal execution with the exact reviewed overrides. No Transaction Service
publication is required before this direct execution. Failure after approval
keeps the genuine signature saved for normal Execute/retry; worker interruption
does not auto-resume an unsubmitted combined intent. Ledger retains separate
EIP-712 approval and outer-transaction device confirmations. No new storage
shape, signer classification, secret release, or session-restoration path is added.

Owner authorization selects one concrete WalletChan record. Bankr signs via
the pinned credential/session-restoring typed-data path; private-key and seed
owners use requested-account-only local key resolution; Ledger owners reuse the
central device-bound EIP-712 signer. Every signature is recovered against
locally rebuilt Safe EIP-712 data and the current owner set before
persistence/publication. Impersonators, Safe accounts, contract owners,
duplicate/removed owners, and unknown Safe signature types never count toward
quorum. Agent passwords may approve or execute ordinary Safe transactions but
cannot reveal secrets or authorize future configuration changes.

`safe/accountTypePolicy.ts` is the single account-type extension point for this
flow. Its exhaustive matrix covers every `AccountType` and independently
declares owner signing, outer execution, the central signing path, and
fee-token execution. Safe discovery, capability derivation, durable proposal
decoding, owner authorization, execution, and renderer account filtering use
its guards and derived types. Adding a wallet type therefore fails compilation
until its Safe capabilities are chosen, without duplicating eligibility lists
throughout the feature.

Safe Transaction Service traffic goes directly from the extension to Safe's
official gateway. There is no WalletChan Safe API route, server credential, or
telemetry hop. `safe/serviceRegistry.ts` fetches and memory-caches the official
Config Service, rejects duplicate/malformed chain IDs, excludes non-EVM
networks, and accepts Transaction Service URLs only under the exact
`https://api.safe.global/tx-service/*` boundary. `safe/serviceClient.ts`
restricts operation paths and methods, checksums address parameters, rejects
redirects and ambient credentials, and bounds response size/time. Proposal and
confirmation writes use the same direct boundary.

Broad owner/address discovery is start-rate-limited below Safe gateway's
per-second quota and retries one explicit `429` with bounded backoff. This
prevents a broad visible-network scan from silently dropping later chains.
Owner discovery paginates the visible Safe intersection in four-chain batches and the
renderer appends each verified batch immediately rather than waiting for the
complete scan. When visible, Ethereum, Base, Arbitrum, and OP Mainnet lead;
the remaining mainnets follow a checked-in DefiLlama activity snapshot (24-hour
fees with TVL fallback), followed by the other visible networks and testnets.
The activity snapshot affects latency only, not eligibility. The UI progress
total therefore matches the user's visible Safe-supported chain count. It
renders each verified chain as its resolved network logo with the chain name in
a hover tooltip. The trusted handler bounds batch offsets/limits and resolves
the same selected account ID afresh on every page. Before the first batch, a
zero-chain count-only page resolves that total without making a Safe owner
query. The centered loading state appears synchronously as `Finding Safes…`
while that local count preflight resolves, then becomes
`Checked 0 of N networks` rather than displaying
an unknown/zero total.

Owner discovery is scoped to one exact account ID selected in the Add Safe UI.
Selecting that owner starts the progressive lookup immediately; there is no
second submit action. Selecting a discovered Safe reuses its already verified
snapshots and suppresses the manual-address auto-probe, avoiding duplicate Safe
service and RPC traffic.
Both owner discovery and manual address probing register their exact verified
snapshots in a bounded, 30-minute, service-worker-memory receipt cache. The
renderer receives only opaque receipt IDs. `importSafeAccount` requires those
IDs to match the requested Safe address and every selected chain, recomputes
local-owner capability against current accounts, and persists the cached
snapshots without repeating Safe-service or RPC verification. Receipts are
discarded after a successful import; worker restart, expiry, address mismatch,
or chain mismatch fails closed and requires a fresh check. No verification
receipt is written to Chrome storage.
The background resolves that ID against current
Bankr/private-key/seed/Ledger/Trezor records
and passes only that one address to `findSafesOwnedByAccount`; view-only, Safe,
missing, or stale IDs fail before network access. Direct Safe-address import is
a separate Safe-service preflight followed by exact onchain verification and
discloses no local owner address.

Safe account settings exposes **Refresh Safe details**. With no exact chain
requested, the background starts two independent paths concurrently: configured
RPC verification for every already imported snapshot, and Safe Transaction
Service discovery across only the remaining visible Safe-supported networks.
A Transaction Service hit is never persisted by itself; the candidate must pass
the same exact onchain proxy, singleton, version, owner, threshold, module,
guard, and fallback verification before its chain-keyed snapshot is merged into
the existing address account. Service discovery errors are returned as bounded
partial-status metadata and do not fail or downgrade a successful known-chain
RPC refresh. Exact-chain proposal review retains its narrower direct-RPC-only
behavior and never broadens into discovery.
Account settings keeps the complete authority card visible when the Safe has one
verified deployment. With multiple deployments it instead shows one compact,
collapsed network row per chain; the accessible one-at-a-time accordion reveals
nonce, Safe Wallet link, owners, singleton, threshold, service status, and
security-extension details only for the selected chain.

On the homepage, Safe accounts reuse the same `HomeQuickActions` component as
Bankr, private-key, and seed-phrase accounts so Send, Swap, Shield, and More
retain identical order, icon geometry, sound, focus, and hover behavior. Safe
Send and Swap always remain enterable because wallet-initiated actions do not
inherit a global/dapp chain. Their shared network browsers keep every visible
network searchable, rank verified Safe deployments first, and disable
undeployed rows with a **Safe not deployed** label; final review also rejects a
stale unsupported selection. Shield stays visible but disabled. No
Safe-only action row is added. Pending proposals surface through one compact approval banner whose
View action opens the approvals inbox; Safe security remains in account
settings. The banner and Chrome action badge share `safe/proposalStatus.ts`:
all unresolved records, including blocked/stale requests, count as pending;
executed, cancelled, replaced, failed, and hidden records do not. Activity
normalizes Safe service JSON origin metadata before display,
bounds each proposal row, and hides the transaction empty state whenever Safe
proposal activity is present.
When a Safe is connected to the active dapp, the bottom dock's network drawer
continues to show every visible network but enables selection only for chain IDs
present in that Safe's verified snapshot map. Other rows remain searchable and
are labeled **Safe not deployed**. The renderer reloads this public chain set
after a Safe network refresh; ordinary account types retain the unrestricted
drawer. Selectable Safe deployments are ranked above unsupported rows before
the existing funded-value and Ethereum ordering is applied. The WalletConnect
screen's network chooser uses the same verified chain set and ordering: every
visible network remains listed, undeployed rows are disabled and labeled, and
only verified Safe deployments can change WalletConnect's active chain.

The approval inbox is presented as **Safe Requests**. Its header uses the
official Safe mark, and its account block directly reuses
`AccountSettingsIdentity` so name/type/address/copy/explorer behavior stays
identical to account settings. `SafeProposalRow.tsx` composes the shared
separator-list primitives and `safeProposalPresentation.ts` projects validated
records into human action, a wallet/contact-resolved counterparty, and lifecycle
status. The leading chain logo owns network context; rows do not repeat the
chain name or Safe-service origin in text. Each visible row shows its actual
Safe nonce as **Nonce #N**; same-nonce alternatives deliberately repeat it. For
verified future-nonce records, `safeProposalSequence.ts` resolves the freshly
verified live nonce or earliest pending lower nonce for the same Safe and chain.
Before quorum the row says **Needs approval · Queued**; at quorum it says
**Queued · Execute nonce #N first**. Configuration-blocked rows remain simply
**Blocked**, so the UI never invents a nonce dependency.
There is no raw proposal-creation form in this inbox; reviewed wallet, provider,
WalletConnect, and batch intake remain the proposal creation boundaries.

The wallet Swap surface is also a reviewed Safe proposal boundary for
same-chain swaps. It obtains the same firm quote and ordered approval/Permit2/
swap calls as the legacy wallet paths, but `swapSubmissionModel.ts` routes a
Safe to `safeSwapProposal.ts` before any Bankr or local EOA execution handler.
That adapter normalizes call values and creates a wallet-origin draft through
`createSafeProposal`; the Safe transaction builder performs canonical
MultiSend wrapping when multiple calls must be atomic. The renderer opens that
proposal in the shared Safe request screen, where
Bankr/private-key/seed/Ledger/Trezor owners approve and a selected EOA later pays
execution gas. Impersonators remain
blocked. Cross-chain Safe bridge selection remains disabled because reusing a
Safe address on another network is unsafe until WalletChan verifies that the
destination Safe deployment exists there.

Opening a Safe row now uses the same `ConfirmationScreen` information order as
single and batch transaction requests: requesting-app identity, chain-qualified
estimated changes, read-only reviewed call cards, progressive advanced details,
and one sticky decision bar. Safe lifecycle state and validated owner progress
stay inside Request details instead of creating a separate Safe-shaped approval
form. Advanced details permits changing the nonce only while a request is
unsigned. The trusted-UI `changeSafeProposalNonce` route re-verifies live Safe
configuration and the minimum onchain nonce, then atomically replaces the
proposal identity without changing its calls or dapp route. Advanced details
keeps this exceptional action behind a pencil beside the nonce; its inline
editor accepts an already reserved nonce as a deliberate competing replacement,
while automatic intake never does so. Before quorum the footer says
**Signing with** and defaults to the first available linked owner, including
while a later Safe nonce is queued behind an earlier request. At
`readyToExecute` it changes to **Execute with**,
defaults to a locally controlled Safe owner, and exposes the other supported
private-key/seed/Ledger/Trezor accounts through the identity dropdown. The exact outer
`execTransaction` request is passed through the normal local-account gas tier
and custom-fee component plus the shared fee-token selector. Fee-token
availability and quotes are recomputed for the selected executor and proposal
chain; a quote for one executor cannot authorize another. Ledger and Trezor
executors see native gas only and reuse the normal device-wait status while
approving the outer transaction. When quorum is reached on a future nonce, the executor
identity remains visible but fee estimation and Execute stay disabled with the
earlier nonce named; refreshing the Safe enables them once that nonce becomes
current. That nonce reconciliation derives draft/awaiting/ready state again
from the validated stored confirmations and live threshold, repairing a
service-merge lag where the confirmation count already reached quorum while
the durable state still said `awaitingApprovals`. Safe approval and
execution never render an inline
password field: like ordinary transaction/signature confirmation, they consume
the current expiry-checked master/agent/passkey session and fail closed with an
unlock instruction if no coherent signing capability can be restored. The
renderer also pins the action the user pressed for the lifetime of that UI
operation. Intermediate `authorizing`, `publishing`, and execution-claim
storage writes therefore retain the Approve/Execute loader instead of briefly
falling through to a Back action.

Safe request asset simulation is selected explicitly for every proposal; it
does not infer Safe identity from whether quorum has already made an outer
execution request available. Candidate discovery traces each reviewed
underlying call directly from the Safe and supplements the access lists with
bounded calldata-derived token addresses. It never treats a Safe proxy's
non-empty response to an unsupported ERC-7821 `execute` selector as proof that
the underlying assets were visited. Before quorum, this Safe-address pass owns
the estimated deltas. Once quorum exists, the same deltas are merged with an
exact signed `execTransaction` simulation, whose outer-envelope result remains
the authoritative revert verdict. Underlying Safe calls also receive the
shared persistent ERC-20/Permit2 approval projection. An exact outer revert
clears those permission rows; if the exact envelope cannot be simulated, rows
are retained only as unverified so the underlying-call approximation is never
presented as final Safe state.

Reject remains available beside the primary action through quorum. With no
collected signature it terminalizes the unsigned request locally. Once any EOA
or visible unsupported confirmation exists, `startSafeProposalRejection`
creates or reuses Safe Protocol Kit's canonical rejection envelope: an empty,
zero-value call from the Safe to itself at the original nonce. The replacement
starts as a private review draft, excluded from Requests, Activity, and pending
counts until an owner signs. Back discards that unsigned canonical wallet draft
under the proposal-storage lock; active signing claims and saved signatures
prevent removal. It is never published without a signature. Once signed, it
collects a fresh threshold through the normal Bankr/private-key/seed/Ledger
approval path and uses the normal local executor and exact-envelope gas flow.
Back then becomes navigation only; pending signed proposals
cannot be hidden. The original record and its injected/WalletConnect/ERC-5792
result route become cancelled/failed only after the rejection transaction has
a successful onchain receipt. If the original wins the nonce race, the
rejection proposal is instead marked replaced.

`getPendingSafeRequests` projects the actionable inbox, Home count, cold routing,
and badge from local records. An executing or ambiguous outer transaction/user
operation hash suppresses every competing request at the same chain/Safe/nonce
immediately; those unresolved records remain in Activity and receipt recovery.
Confirmed executions keep their nonce slot suppressed while competing records
and provider routes finish settlement. A submitted execution marked replaced
after verified nonce advancement also keeps the consumed slot suppressed.
Stale service approval states cannot resurrect an original already cancelled
by a confirmed rejection receipt.
Safe Activity orders and groups by execution time: receipt block `executionAt`,
local executor submission/preparation time while pending, or service execution
date for imported executions. Legacy terminal records fall back to the saved
executor time or stable creation time; sync updates never change Activity time.
Proposal creation time remains unchanged
for identity and unresolved approval reviews. Block-time enrichment is bounded
and best effort and never prevents applying a verified receipt.
A failed execution restores the original request to the inbox. Cancellation and
provider/ERC-5792 failure still require a confirmed rejection receipt. Renderer
loads ignore stale responses so service sync cannot overwrite newer submission
projections.
Automatic startup/unlock Safe routing further selects attached local
injected/WalletConnect/ERC-5792 requests only. Imported service proposals and
wallet-created proposals remain in the Home Safe Requests banner. Explicit
proposal selection made before unlock still resumes that chosen review.

Execution refreshes authority, packs sorted confirmations, and estimates and
simulates the exact `execTransaction` envelope for the selected local executor.
Once an executor is selected, the estimated-change preview runs two read-only
simulations in parallel. The underlying-call pass executes the reviewed calls
directly from the Safe address and owns Safe token/native deltas. Its isolated
TxSimulator override fully replaces the Safe proxy code and storage, preventing
proxy slot 0 from colliding with the simulator's slot-zero NFT receipt array.
Because that replacement cannot faithfully execute a Safe self-call such as
`addOwnerWithThreshold`, a second pass invokes the exact signed
`execTransaction` envelope from the selected executor without replacing the
Safe. That exact outer pass owns the success/revert verdict; an unavailable
outer pass is reported as unavailable rather than inheriting a false revert
from the underlying pass. The same isolated override remains used by single,
batch, and injected batch-gas simulation paths for every account type.
The shared transaction fee control supplies bounded gas-limit and EIP-1559
overrides; the background validates them and repeats the exact envelope
simulation immediately before RPC submission. A revert keeps execution blocked
by default, but the shared likely-to-fail confirmation lets the user explicitly
proceed; that literal boolean acknowledgement is forwarded to the background,
which may tolerate only the simulation error while retaining every live Safe,
executor, auth-epoch, gas, serialization, and duplicate-submit gate. The
broadcaster persists the
exact serialized outer transaction and its deterministic hash before crossing
the RPC boundary. Any durable execution claim, hash, or signed-byte record
blocks both renderer and background from preparing another outer transaction,
even if a stale service response says the proposal is ready. Lost responses
become `ambiguous`; reconciliation starts automatically, checks receipt and
Safe nonce, and may resend only those identical signed bytes with bounded
backoff. At that same irreversible boundary, WalletChan adds one deterministic
normal transaction-history record for the private-key, seed-phrase, or Ledger executor
that pays gas. Its `from` is the executor, its `to` is the Safe, and its data is
the exact outer `execTransaction` envelope, so only the executor account's
Activity list receives the normal history row. That row also stores the Safe
address and nonce in additive `safeExecutionMeta`; Activity uses the marker to
show the Safe logo and `Execute Safe Tx #n` instead of the originating dapp's
generic contract-interaction identity. The ordinary
receipt poller owns pending, confirmed, reverted, gas, asset-change, and details
behavior. Transaction details retain that semantic Safe execution label when
the asynchronous calldata decoder later resolves the technical outer function
as `execTransaction`; the lower-level decode remains available in Advanced
details. Safe reconciliation only repairs and resumes that same row after an
MV3 restart. A visible review wakes this same background route every ten seconds;
it does not own or infer terminal state. The confirmation footer becomes a
passive **Confirming onchain…** state rather than offering another Execute or
routine manual reconcile action. If every receipt RPC is unavailable, a yellow
**RPC unavailable. WalletChan will keep checking automatically.** notice makes
the delay explicit without treating it as execution failure. Reset and account
removal are blocked while a Safe effect is unresolved. When the selected record
transitions to `executed`, the request surface closes automatically and Home
opens the Safe account's Activity tab; loading an already-terminal Activity
record does not retrigger that navigation. Safe Activity retains all visible
proposal records, sorts them by descending Safe nonce, and projects them through
the same date-grouped ledger, origin identity, chain badge, and inline status
grammar as ordinary transaction Activity. Visible Safe rows resolve the same
local calldata function names as transaction details and reuse the batch action
summary, so single and multi-call labels do not fall back to generic request
copy when the reviewed calldata is decodable. The resolver keys its retained
result by proposal ID and calldata rather than refreshed proposal-array identity,
so routine Safe synchronization cannot flash the generic fallback between
equivalent records. The app records whether a proposal
detail was opened from Activity; its Back action then returns directly to the
Activity tab through the same tab-precedence action used by ordinary transaction
details, while the screen stack restores the saved Activity scroll position.

Injected dapp connection and account reads expose the selected imported Safe
after the ordinary origin permission grant, independently of cached signing
capability or the connection request's network. The connection picker therefore
allows Safe selection just like the ordinary account switcher; it does not label
a missing chain snapshot as observe-only or block address sharing. The background
still requires the imported Safe record and enabled injected-dapp feature.
WalletConnect session negotiation retains its exact verified, actionable-chain
requirements. Safe message signing/EIP-1271 remains disabled. Transaction
requests reuse the durable proposal state, and `eth_sendTransaction` receives
only the real outer transaction hash after execution; `safeTxHash` is never an
Ethereum transaction result. ERC-5792 tracks the proposal under a WalletChan
bundle ID, releases that ID to injected/WalletConnect callers only after the
first explicit owner authorization, and attaches the execution receipt after
success. WalletConnect retains the pre-authorization request in its durable
terminal outbox, so a worker restart cannot turn the draft into an early ACK.

### Safe transaction review warnings

`chrome/safe/transactionRisk.ts` provides bounded, presentation-only analysis for
exact-schema external SafeTx V3/V4 requests and imported Safe proposals.
`components/SafeReview/SafeTransactionWarnings.tsx` renders warnings outside the
clear-signing/simulation branches, shared across every owner signer type. A known
MultiSend address only suppresses the delegatecall warning when the signed domain
matches the request chain, the pinned deployment metadata explicitly maps that chain,
and complete canonical ABI decoding yields exclusively CALL entries. Inner/nested
delegatecalls, unknown chains, malformed or oversized batches retain the warning.
This does not classify underlying calls as harmless. Zero-length batch call data
is decoded as 0x without attempting an out-of-range viem slice at the buffer end.

Every nonzero signed gasPrice produces a compact gas-reimbursement warning with
payment asset and recipient details; zero refundReceiver is Transaction submitter.
Imported proposals retain their original signed fields/hash. Refund-bearing rejection
proposals no longer imply that the whole Safe execution has no asset changes.
Warnings do not alter confirmation permissions, signatures, or existing simulations,
and do not add amount estimates. `SafeRiskDecision` uses the shared SIWE
`WarningAcknowledgementPopover` in the sticky decision area, with critical red
styling and a full-trigger-width disclosure. Both the primary button and its UI
handler require acknowledgement. `useSafeRiskDecision` synchronously resets it
for exact payload, chain, request and actor/action changes, including A → B → A.
The confirmation button shows a warning triangle while acknowledgement is missing.
The `/test#safe-signatures` playground has V3/V4 controls for both warnings, nested batches and negative controls.

### Safe requests without a local owner

Safes without a linked eligible owner show an amber Add a Safe owner reminder
below Home's account switcher. It opens the existing Add account flow and
updates from current Safe metadata and accounts; no onboarding marker is stored.
Valid observer-Safe transactions (injected, WalletConnect, and ERC-5792) may
create unsigned review drafts. Approval remains disabled until an eligible owner
is available; blocked Safe configurations still reject draft creation. Owner
proof, live authority verification, and final signing/execution gates remain in
force. Injected Safe message requests are pinned as `accountType: "safe"` in
`pendingSignatureRequests` for reject-only review: the UI disables Sign and
explains that Safe message signing is unsupported. Generic direct-signer
preflight and signature release still reject Safe records. WalletConnect does
not advertise unsupported Safe signature methods.
