# Recipient, order, history and execution boundaries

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
relay is trustless. Builder inclusion and physical device QA require
separate verification before release.
