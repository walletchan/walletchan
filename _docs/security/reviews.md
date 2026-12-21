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
