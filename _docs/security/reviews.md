# Recipient, order, history and execution boundaries

### Swap quote expiry

WalletChan checks the review deadline during signing and before submission.
A Safe swap retains its deadline across local approval, publication, execution
and retry. Expiry still permits rejection and receipt reconciliation. A Safe
signature does not encode this local deadline. Other clients can still execute
a published proposal, and expiry cannot recall an already submitted transaction.

### Send ENS history advisory

`getEnsRecipientHistory` is wallet-UI-only in the exhaustive message audience
policy. It accepts a normalized bounded ENS name and an ENSIP-11 chain ID,
queries fixed subgraph/RPC endpoints through existing bounded transports, and
returns public event timestamps only. It never reads account credentials,
changes the recipient, stores recipient history, or grants signing authority.
Its capped one-minute in-memory cache contains public name/chain results only.
The Send renderer discards stale responses and validates returned timestamps.
Loading shows a status label; unavailable or incomplete history renders no notice.
Absence of warnings is never presented as proof of recipient safety. Only address-record updates are
queried; ownership and resolver-change events do not trigger warnings. Offchain/L2
Basename records are excluded.

### CoW order presentation boundary

The Base-only CoW profile binds the exact signed Gnosis Protocol/v2 domain and
canonical EIP712Domain/Order schemas to the reviewed chain/settlement pair.
Unknown domains, chains, schemas, scalar values and unsupported token/balance
combinations retain raw review; neither registry nor proxy descriptors can
bypass the CoW-looking-order guard. Native sentinels are positional, receiver
zero resolves only through the pinned signer, signed fees remain visible, and
partial orders are labelled as limits. Token names/prices and receiver labels
are display metadata, not protocol identity or authorization. Opaque appData is
never fetched/interpreted. No signature input, backend authorization, secret,
message route or persisted shape changes. Existing five-signer, master/agent,
Safe/view-only and final-release policies remain authoritative.

### Signed message history boundary

`walletchan-history` v4 adds encrypted `signatures`/`signatureAccounts` and
non-secret `signatureState` stores. Account address/type are encrypted once per
account; each encrypted signature repeats its ID, account reference and timestamp.
Reads check these against public envelope indexes and verify the encrypted shared
account ID/address against the signature reference/owner index. Ciphertext movement between rows fails integrity checks.
No returned signature, private key, seed, device/path binding, API credential or
session token is added to history. Message content itself can be sensitive.
History-only AES-GCM reads/writes allow at most 2 MiB plaintext, accommodating
the provider character limit even for UTF-8 Unicode. Existing small records stay
readable in the same envelope; shared secret/vault decryption retains its 1 MiB
ciphertext bound. Oversized or tampered history fails closed. Encrypted
rows plus shared metadata have a 25 MiB / 10,000-signature retention budget with visible prune accounting.

Generic release preserves the wallet-secret lock, pinned account/hardware,
external typed-data, origin/topic/credential and reset/effect-lease gates.
History persistence repeats live session-key/auth-epoch checks; authority is
rechecked after asynchronous recording and discarded releases remove their rows.
A database/encryption failure blocks release instead of silently losing history.
A durable authorized record does not prove delivery after worker interruption.
Internal Safe/grant/sponsored/UserOperation records use their owning authority
boundaries and never bypass feature-specific signer support.

The activity history messages are wallet-UI-only and require a current unlocked
session; decryption/export rechecks auth epoch, vault-key identity and expiry
before returning plaintext. Master and agent sessions can inspect/export activity;
this does not grant secret reveal. Export projects explicit transaction fields,
excluding raw transaction bytes, calldata, authorization lists, internal recovery
records and credentials. React renders signed content as escaped text, and UI
copy/download requires user action. JSON contains decrypted private activity.
Reset clears all three signature stores; transaction-history clearing leaves them alone.
Password rotation preserves the general key, so signatures need no re-encryption.

### Device-local tab selection

`chrome.storage.local.tabAccounts` contains only tab-to-account-ID preferences,
validated as safe nonnegative integer tab IDs and bounded account IDs. It is
owned by the account repository's `local:tabAccounts` lock. Global selection
remains in sync. The locked migration copies the legacy synced map before use,
never overwrites a present local map with sync data, and preserves the legacy
copy read-only for one release cycle. Copy failure cannot delete the source.
Reset and fresh-onboarding cleanup include both storage areas. This migration
creates no origin permission, signing capability or pending-request authority;
exact-origin visibility and pinned-account signing gates remain independent.

### ERC-7828 Send recipient binding

Chain-qualified Send inputs are bounded and normalized before any RPC request.
Chain labels resolve only under authoritative `on.eth` through the configured
Ethereum client; registry-supplied network URLs are never used. Explicit chain
IDs require the EVM namespace. ERC-7930 records require version 1, EVM type,
a minimally encoded positive safe chain ID, exact byte lengths and no embedded
account address. Optional ERC-7828 checksums are verified against the resolved
address and destination chain. Qualified names use ENS records for the target
coin type, without independent suffix-based name-service fallbacks.

Input epochs discard stale chain/address results, including A → B → A edits.
Send withholds the recipient address and blocks Review during mismatch or
resolution. Switching is explicit and clears prior amount/token/calldata state;
unknown, hidden and account-ineligible targets cannot bypass network policy.
The shared submission owner rechecks expected-chain/token-chain equality for
normal, sponsored and fallback sends. Existing pinned review and signer policy
remain authoritative; no signing capability, provider route or storage shape
is added. Tests cover every account type at the shared submission boundary.

### Hardware swap and bridge execution

Built-in Ledger/Trezor swaps and bridges reuse the existing chain-bound,
recovered-signer-verified transaction adapters. The trusted-UI direct route
validates the locked account/from and every leg's chain, retains its reset
barrier, and runs each leg sequentially. Both master and agent sessions are
eligible; no wallet secret is revealed. The worker captures the auth epoch after
restoration and rechecks it, live session expiry, and exact account/type/address/
device/path before signing and after device approval, including after history
commit immediately before broadcast. Fresh opaque Trezor attempt IDs prevent
stale SDK result reuse. Per-leg native gas overrides and source bridge metadata
reach normal history/receipt tracking. Each dependent prompt requires a
successful receipt for the exact preceding hash. Timeout or a mismatched
receipt stops execution and leaves Activity tracking the original hash.
Rejection, known revert, ambiguous send,
or post-send history failure stops the unsent tail; partial execution is reported
with a warning and never retried automatically. Batching, delegation and
token-paid gas remain disabled for hardware accounts.

### Multi-token reviews

Multi-token Send and Swap reuse the trusted UI swap handlers and existing
account locks, signer adapters, session checks and native gas overrides.
No provider method, content-script access or secret store is added. A plan
does not resume after interruption. Every selected network requires a valid
review, including contract-recipient consent for Send. Check each native debit
before grouping. Local swaps spend only the selected native amount. Bridges
can also attach a separately displayed native fee. Bankr batches must match
the encoded reviewed calls. Local atomic reviews bind the existing delegate,
the target delegate and whether authorization is required. A changed or
unreadable delegation stops the operation. Check the earliest quote expiry
after signing and before submission. Never reuse a submitted nonce to recover
from a history failure. Stop on a known revert or uncertain outcome and
release only unused reservations. Source transactions and destination
settlement remain distinct. See STORAGE.md for grouped bridge metadata.

### Sponsored rescue

Rescue routes are wallet-UI-only and require current master authority.
The compromised flag changes transaction routing. Message signing retains
the usual SIWE, EIP-712, pinned signer, origin and release checks. A flag
change alone does not invalidate a pending message. Safe owner signatures
retain their own approval checks. Signing a message can authorize another
party to act later. Rescue cannot control how that party submits a transaction.
ERC-7715 grants retain the standard permission review and live delegation
check. A grantee can exercise the approved permission independently of
WalletChan. For a sponsored revocation the worker reconstructs the exact
disableDelegation call from the active grant and checks it against the
wallet-authored request before signing and dispatch. Arbitrary manager
calls remain blocked.

Guided review accepts asset identities, account IDs, network, relay and
recipient. The worker constructs every transfer. Editing gas in a guided
or sponsored review replaces the single-use ID and recomputes the fee
ceiling from validated fields. The worker preserves the original expiry,
identities, submission route, nonces, assets and any pinned call plan.
Insufficient funds or fees below the reviewed base plus priority block
confirmation. Sponsored review accepts a fingerprint of a stored
transaction or batch, or a wallet-authored swap/bridge plan.
Pending requests must still match the original origin, provider
authorization, caller and account. A confirmation claims the same
request ID as ordinary approval and rejection. Any added claim transfer
is explicit in the review. Swaps are matched to bounded, worker-pinned
quotes. Multi-token Send must match exact reconstructed transfer calls.

The worker verifies chain ID, deployment runtime hashes, fresh state,
account roles, destination code, balances, nonces and fee ceiling. The payer
must be an EOA. Either account can have an EIP-7702 delegation. The worker
checks its format without vetting the delegate. Other recipient code requires
explicit contract consent on the single-use review. Bridge reviews use the
receiving network for this decision and recheck its recipient code at signing
and dispatch. Changes to reviewed code require a fresh review. Flag changes
and auth epoch changes also invalidate the review.
The worker checks authority before signing, simulation and transmission.
It reserves the payer and request before dispatch. A stop before dispatch
restores the previous reservation and preferences if that reservation is
still current. Once dispatch starts, a timeout leaves the guard in place.
A fresh EIP-7702 authorization and an exact, expiring single-use grant
allow the payer to submit one batch through MetaMask's DelegationManager.
The worker alone creates the zero-value call to the source's `execute(batch)`.
`ExactExecutionEnforcer` binds its target, value and full calldata.
The inner calls still reject dapp-supplied self-calls.
Installing code can survive a revert. The key remains compromised.

A balance increase is enforced for guided transfers, direct transfers,
appended claims, multi-token sends and same-chain swap minima. It depends
on honest token behavior. Arbitrary dapp calls and bridge deliveries have
no general onchain postcondition. A stale authorization can be skipped.
A successful receipt alone cannot prove an arbitrary protocol outcome.
Contracts see the gas payer as transaction origin. Use a dedicated payer
with limited funds and no valuable approvals. WalletChan warns when the
payer or recipient belongs to the source’s seed group. It cannot infer
the derivation of separately imported private keys.

On private routes the configured RPC sees reads and unsigned previews. Flashbots
receives the complete signed envelope even during simulation. A fresh
identity authenticates relay requests. Ethereum and Sepolia request four
blocks and hash-only hints without additional builders.
BNB Chain uses 48 Club for validation and an unmerged private bundle
limited to 80 blocks. Its simulation receives the signed authorization
and grant. Filtered logs and state changes can reach searchers. See the
[network policy](../../apps/extension/src/chrome/rescue/README.md).

Other eligible networks use the configured RPC after an explicit public
route review. The RPC receives the signed authorization and payer-bound
grant in eth_call, then the signed transaction in eth_sendRawTransaction.
Public transactions have no relay block limit. The grant expires but
the transaction can still be included and consume gas. OP Stack networks
can charge L1 data fees in addition to the reviewed execution fee.

A failed private route never switches to public. There is no automatic
replay. A transport error after
dispatch leaves inclusion uncertain. Check the saved hash, canonical
receipt and recipient balances. Neither the read RPC nor the private
relay is trustless. Verify builder inclusion separately before release.

## Account setup and import messages

For the routes in `lib/privateAccountMessage.ts`, only an empty handshake goes
through runtime messaging. The background issues a single-use ticket valid for
ten seconds and retains the trusted UI sender for normal route authorization.
The UI sends the ticket and payload directly to the active Chromium worker or
Firefox background page and receives the reply over a transferred MessagePort.
Failure must never fall back to broadcasting credentials. This covers onboarding
credentials, private-key, seed and Bankr imports, seed previews, GridPlus pairing,
reconnect and onboarding completion. The GridPlus onboarding stage has its own
document binding and lifetime. See `scripts/private-account-runtime-qa.ts`.

## GridPlus Chromium boundary

See [GRIDPLUS.md](../GRIDPLUS.md). Existing-wallet pairing/import requires a coherent live master
session; signing accepts existing master/agent and eligible passkey sessions.
Encrypted `gridplusPairings` credentials use the general vault key with exact
purpose/identity/generation binding, never a separate password or plaintext SDK
state. Reset and final-account removal include pairing cleanup. Master recovery
checks pairing decryptability and account references.

The optional relay URL belongs to the encrypted credential. Legacy credentials
use the build default. Reuse requires matching both device ID and endpoint.
Setup, credential decoding and offscreen validate the URL. Offscreen also
checks the restored SDK base URL against that pairing on each request.
Signing never takes a relay override from a dapp or falls back to another host.

The wallet-UI-only `gridPlusReconnect` route requires master authorization.
It uses the encrypted pairing for the selected account and accepts no device,
key, relay or derivation overrides. A two-minute, document-bound operation
checks the session, credential generation, account, wallet UID and derived
address. Recovery cannot sign, broadcast or alter accounts. The user returns
to the pending review and must explicitly confirm again.

The background owns auth, request/account/chain pinning, wallet UID, credential
generation and final release checks. The sole runtime SDK import is in offscreen;
its service-worker message listener checks the exact background script URL and
returns secrets only through a transferred MessagePort. Secret-bearing requests
must never use `runtime.sendMessage`, which broadcasts to UI listeners.

Every returned message, typed-data or transaction signature is recovered against
the imported address. Transaction bytes are rebuilt locally from reviewed fields.
Contract decoder metadata comes only from the bounded ABI lookup inside the
serialized operation. Live authority is rechecked after lookup. Offscreen
revalidates the selected function against exact transaction calldata, compiles
an RLP decoder, and rejects oversized payloads/decoders before SDK signing.
Wallet confirmation covers the request even if the Lattice1 displays raw
bytes. There is no separate raw-data warning or acknowledgement. Only the
background can permit a missing decoder. A reported proxy requires a fresh RPC
match. Decoded metadata is rechecked around the device prompt. Offscreen
revalidates the entire multicall or Safe CALL tree before signing, limiting
it to three nested levels and eight inner calls. Plain ERC-7821 self-batches
must round-trip through the signing encoder before the outer decoder is attached.
The Lattice1 decoder covers only the outer execute call.
Unknown modes or noncanonical payloads receive no inferred call list.
An invalid supplied decoder or oversized decoder still fails closed, even when
the raw-calldata flag is present; device signing is never retried with weaker
review after a failed decoded attempt. Outer ABI decoding does not
attest contract safety, parameter-name authenticity or nested-call coverage.
Transaction digest fallback is blocked, including native transfers/deployments.
No SDK automatic ABI/4byte network fetching or new persisted state is enabled.
For EIP-712 requests beyond device limits, the SDK can send only the digest.
The device then cannot display the original fields. WalletChan still verifies
the signature against the full typed data and selected account. One device operation
runs at a time; cancellation/lock prevents late release while retaining the slot
until upstream settles. After the final broadcast authority gate, cancellation
cannot misreport an already-started submission as an unsubmitted device request.

SDK 4.0.0 is pinned and patched: zero retries, connect deadlines, bounded body
streaming, no redirects or ambient credentials, and exact single-zero-byte
handling for personal messages and EIP-712 dynamic bytes. Reachable nested
arrays use generic signing of the verified 66-byte EIP-712 preimage before
any prompt. A device rejection never triggers a second signing mode.
Build-time dependency transforms remove dynamic global discovery/ASN.1 constructor
generation while retaining existing CSP guards. Normal builds allow an explicit custom relay,
including loopback. `VITE_GRIDPLUS_SIMULATOR=true` changes the default to loopback.
Store packaging rejects that flag. Chromium builds include the production signer by default. Firefox omits SDK
authority; feature detection does not grant advanced account capabilities.

Review firmware coverage and dependencies before release.

Initial GridPlus onboarding is a separate empty-wallet authority: only the exact
onboarding document with a live keepalive lease may stage a pairing in memory.
Tickets bind document ID, auth epoch and expiry; existing credentials/accounts or
pairing residue reject this entry point. No pre-password persistence occurs.
`gridPlusCompleteOnboarding` consumes its ticket, creates the normal master vault
through the existing marker lifecycle, revalidates document ownership, and hands
account import back to the master-only importer with device/path re-verification.
Closing the document revokes both pre-password and finalizing tickets. Auth
initialization only retains the intentionally consumed ticket in local call scope;
other global stage state is cleared normally. Failed incomplete initialization
uses existing rollback, including `gridplusPairings`; complete wallets are never
wiped by delayed rollback. Ordinary UI/provider messages cannot invoke this
onboarding exception.

### GridPlus EIP-7702 authority

The internal EOA execution adapter does not grant request authority. Existing
local/seed and device callers retain pending-request claims, live origin/topic
authorization, reset barriers, custom-delegate master gates and final effect
leases. Automatic repair remains canonical-default-only. GridPlus authorization
and outer transaction approvals pin the same auth epoch; each reconnect retains
wallet UID, account path/address and pairing-generation checks.

Only the canonical chain-specific 0x05 RLP authorization preimage is accepted.
The background recovers its signer, reconstructs the tuple and validates exactly
one selected-account authorization against the outer chain and nonce + 1.
Offscreen independently rejects malformed/chain-zero preimages, mismatched
type-4 lists, unsupported firmware and oversized payload/decoder combinations.
Type-4 encoding retains the existing decoder checks and no-prehash budget.
No raw digest signer or external authorization-signature release is added.

After device approval, stale transaction nonces and changed installed delegates
fail before RPC. Cross-dapp UI mutations are refused during signing; final source
authorization additionally compares the stored batch with the reviewed snapshot.
Session/device checks and master custom-grant revalidation remain required at
the release boundary. Broadcast still uses one locally reconstructed signed
envelope and tracks ambiguous outcomes by its deterministic hash.

Chromium builds can withdraw individual GridPlus capabilities with
`VITE_GRIDPLUS_DISABLE`. Public recovery batches require single-exit, multi-exit
and ERC-5792 capabilities at intake and when reloading pending operations.
Individual Privacy Pools request validators use the shared custody policy.
The router only admits requests for further authorization.
Native swap/bridge, staking, cleanup and Privacy Pools
execution reuse existing request/effect owners. Token-gas UserOperations,
sponsored transfer authorizations and ERC-7715 grants use guarded internal typed
data signing; external raw ERC-7710 signatures remain blocked. Master-only
permission/privacy policies are unchanged. Token-gas authorizations use the
current EOA nonce (bundler sender); self-sent type-4 transactions use nonce + 1.
Post-device source/session checks precede UserOperation submission and sponsored
relay submission. Single force inclusion reuses the same transaction signing
and decoder checks. Batch force inclusion and raw eth_sign remain disabled.

GridPlus callers return a synchronous source-epoch commit after asynchronous
pre-broadcast preparation. The signer executes it after its final device/credential
check and before beginning the effect, closing revocation during that last await.

### GridPlus EIP-7702 preference boundary

`gridPlusSet7702Enabled` is wallet-UI-only and requires a live unlocked session; no provider/content-script audience may change it. `accounts[*].eip7702Disabled` is optional non-secret metadata for GridPlus only. Writes own the account storage and workflow locks, recheck the auth epoch, and preserve unrelated accounts. Disable-and-reject additionally owns the pending batch rejection claim and verifies its pinned account before writing. Capabilities/intake and execution eligibility check the opt-out; device release/broadcast guards discard approvals after preference changes. Per-account in-memory revisions cover changes during async guards, including disabling then enabling. New approvals are also blocked while the preference write is pending; finishing or failing that write invalidates approvals captured during the transition. Token-gas submission retains its resolved signer revision; permission publication shares the workflow lock and checks the current opt-out. Existing onchain authorization is unchanged, so disabling is a local execution policy, not cryptographic revocation. Normal messages/transfers and zero-address delegation revocation remain possible.
