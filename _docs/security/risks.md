# Residual risk and public data

## Known Accepted Risks

These are security characteristics that have been reviewed and accepted:

1. **Native "Never" sessions retain a recoverable encrypted credential.** A
   password unlock retains the encrypted password; a passkey unlock retains
   only the encrypted 32-byte general vault capability, bound to the current
   passkey factor and master authority. Neither passkey PRF output nor the
   mnemonic key is retained. The ciphertext is in memory-backed
   `chrome.storage.session` and its random AES key is in local extension
   storage. This survives MV3 service-worker suspension but not browser
   closure because the ciphertext half disappears. Browsers without native
   session storage do not persist either recovery half. If the live extension
   service-worker context is compromised, its decrypted API/private-key
   session state is already exposed.

2. **No rate limiting on local unlock attempts.** PBKDF2-SHA256 with 600,000
   iterations slows each guess but does not make a weak password safe against
   an attacker who copies the encrypted profile and guesses offline. New
   passwords require 8 to 256 characters and reject the common-password
   denylist; existing shorter legacy passwords remain accepted for unlock so
   an upgrade cannot strand users. Users with legacy weak passwords should
   rotate them.

3. **`getCachedApiKey` returns plaintext API key** to the extension UI. This is necessary for displaying it in settings and for the UI to function. The UI is same-origin with the background worker.

4. **The wallet-provider content script runs on all websites.** Required for
   dapp detection and provider injection. It bridges only the reviewed provider
   allowlist and exposes no secrets. Trezor uses a separate exact-Suite-origin
   external reply channel with a pinned active-tab/frame/path check; it has no
   WalletChan UI/provider authority. Firefox omits that channel and all Trezor
   setup/transport assets.

5. **RPC proxy in background (`rpcRequest` handler)** accepts allowlisted public
   read/simulation methods against extension-configured RPC URLs. This bypasses
   page CSP for legitimate reads. The boundary rejects redirects and
   literal/reserved private-network targets according to caller origin, and
   enforces request/response/concurrency/15-second limits. Loopback requires a
   loopback caller and LAN targets require the caller's exact hostname unless
   the exact active endpoint carries the trusted Settings-only impersonated-
   transaction opt-in. That explicit exception retains the read/simulation
   allowlist and does not expose submission, signing, debug/admin, or filters.
   The background worker explicitly omits credentials and referrers.

6. **Console logging of migration events and decryption operations** in `auth/legacyVaultKeyMigration.ts`, `auth/sessionHydration.ts`, and `session/restoration.ts`. Logs include timing information ("API key migration completed", "Private key migration completed", "Session restored after service worker restart") but never log the actual secrets (keys, passwords). Acceptable because: (a) Chrome DevTools requires explicit user action to open, (b) logs provide critical debugging information for migration and session restore flows, and (c) no secrets are exposed in log messages.

7. **Private-network classification is hostname-based.** Browser `fetch()` does
   not expose the selected socket address, so the service worker can reject
   literal/reserved IPv4/IPv6 hostnames and redirects but cannot independently
   pin DNS resolution against rebinding. Remote images require HTTPS, omit
   credentials/referrers, accept only bounded raster responses, and never
   expose raw response text. RPC forwarding accepts only a URL already present
   in extension-owned network configuration; users should not add untrusted
   custom RPC hosts.

8. **Pre-hardening public-HTTP RPC entries remain readable.** New public RPC
   additions and edits require HTTPS, but an already-synced HTTP endpoint is
   not silently deleted or disabled during upgrade. This preserves existing
   custom-chain access; its transport remains redirect/credential/size/time/
   concurrency bounded, but HTTP cannot provide server authenticity or traffic
   confidentiality. Editing that chain requires replacing the endpoint with
   HTTPS. Local/private development RPCs may continue using HTTP explicitly.

### Injected chain visibility and connection-first switching

Unconnected injected pages receive Ethereum mainnet as public chain state, not
saved UI chain context. Runtime chain updates require connected account access;
revocation resets public chain state and invalidates pending
switch continuations. `wallet_switchEthereumChain` validates its target before
using the existing exact-origin/top-frame connection approval. After approval it
rechecks target metadata, Bankr support, and connected-origin account visibility.
An imported Safe requires a stored Safe record for visibility, not deployment or
approval capability on that chain. Safe transaction/proposal operations separately
enforce exact-chain deployment and authority. View-only connections never
authorize signing.
Switch results are request-ID correlated and duplicate switches are rejected.
No new message type, permission grant mechanism, secret, or storage key is added.
Add-chain retains its existing connection and network-approval requirements.

Same-origin embedded dapp compatibility reuses the exact top-page provider in
`provider/inpage/sameOriginFrame.ts`. Access to `top.location.origin` must pass
browser same-origin enforcement and match a non-opaque child origin before any
listener is installed. Requests use the top object's bound methods; direct
iframe connection/signing requests retain the existing rejection gates. No
cross-origin forwarding, origin override, or background permission exception is
introduced. The child result router is not installed, so child init/account
messages cannot mutate the top provider state.

### Direct onchain viewer

Chromium allows packaged frames. Only `onchain-sandbox.html` has the separate
manifest sandbox policy. It allows scripts without same-origin privileges,
extension APIs, external resources, forms, popups or child frames. Never insert
site markup into the parent document or grant viewer pages wallet-UI status.
The sandbox receives only the provider's public initialization and responses
over a document-local MessageChannel. The viewer accepts only page-provider
requests and the background still applies external validation and approval.
The configured network RPC is trusted for the website bytes and name binding.

The top-level viewer may also request public banner colors through
`ens-get-theme-tokens`. Keep the banner outside the sandbox and derive its
identity from the validated viewer URL, never from embedded page messages.
`ens-viewer-load` requires the exact top-level packaged viewer. Use the
browser-supplied URL and matching tab URL to identify the name. The sandbox
cannot select a different identity. The `onchain://` permission namespace is
separate from hosted origins and subdomains. Pending viewer approvals require
the matching live Chrome document, tab, top frame and name. Never treat a
stored permission key as browser sender evidence. The browser launcher skips
remote favicon retrieval for contract HTML.

### WNS browsing boundary

Exact `.wei` / `*.wei.limo` / `*.wei.domains` browsing uses the existing
Ethereum RPC transport and pinned WNS registry, independently of ENS. Only
IPFS/IPNS contenthashes or the resolved contract's nonempty, at-most-1-MiB
`html()` output are accepted. Only the isolated sandbox executes direct HTML. Users can also choose
the hosted gateway or local Kubo pinning. The new gateway allowlist retains exact suffix,
matching top-level origin, and message-audience checks. No new secret storage
or signing capability is introduced. DNR interception applies only to main
frames, is disabled with local routing, and installs a tab-bound hosted
fallback bypass to prevent loops.

### GNS contract-hosted websites

GNS contenthash takes precedence over an explicit `contentcontract` text
record. Only a bare/mainnet `eth:` or Sepolia `sep:` 20-byte nonzero address
is accepted; arbitrary URLs, paths, and other chains are rejected. No
resolved-owner fallback is used. Local snapshots use the configured content
chain RPC and bounded onchain HTML pinning; `5219` and raw-calldata `manual`
modes remain distinct. Local content must be nonempty HTML of at most 1 MiB;
non-200, encoded, and chunked responses are rejected. Hosted links preserve
the GNS origin and existing per-tab bypass. No signing or secret access is
introduced.


### ENS multichain identity boundary

Forward recipient resolution requests the selected network's ENSIP-11 coin type
through Ethereum L1. Missing/malformed records and RPC failures never authorize
an Ethereum-address fallback. ENSIP-19 default handling belongs to the resolver.
Reverse names and service fallback candidates must forward-match the actual
address on that network before display. Network changes invalidate both pending
Send lookups and displayed identity state; cache entries are network-qualified.
Chain IDs outside the 31-bit ENSIP-11 range are not truncated.
History `ClearSignedMeta.counterpartyEnsChainId` binds newly verified name
snapshots to the transaction network. Unqualified legacy snapshots remain
readable but cannot supply a verified ENS label. These changes add no secret
storage, message audience, signing capability, or submission path.

Network-independent account management retains verified Ethereum mainnet profiles
for compatibility with existing ENS primary names. This is the no-network API
default only: Send and transaction surfaces always pass their network explicitly.
Explicit chain 0 still requests the default EVM record, and its cached misses
cannot suppress an account profile cached under chain 1.

Known wallet accounts and saved contacts use their established mainnet profile
for display across all networks, including transaction detail pills and signing
account rows. The shared renderer identity hook partitions profile lookups from
unknown-address network lookups and keeps their caches separate. A known profile
is an address-book identity, not proof of that name's payment destination on the
transaction network. Forward name-to-recipient resolution remains chain-specific.

### Safe review warning scope

External exact-schema SafeTx signatures and imported proposals use the shared
presentation-only transactionRisk analysis. Warning suppression never trusts the
registry's global MultiSend fallback: it requires exact network aliases, a matching
signed/request chain domain, canonical complete ABI encoding, and bounded CALL-only
batch contents. Every inner delegatecall (including another MultiSend) retains the
warning. Missing or ambiguous deployment/domain information cannot grant an exemption.
These warnings do not authorize requests or replace existing background validation,
owner/session binding, hash verification, or all-four-signer final release checks.

Nonzero signed gasPrice is disclosed independent of simulation and lifecycle, including
refund-bearing rejection proposals. Imported refund fields are never rewritten. Zero
refundReceiver is the eventual transaction submitter; no estimate or threat verdict
is inferred. No new storage keys or message routes exist. A UI acknowledgement
binds to exact reviewed data and actor/action; it is not a background
authorization capability.

## Legacy ERC-20 address padding regression (2026-09-08)

The known-selector calldata guard includes `increaseApproval` (`0xd73dd623`)
and `decreaseApproval` (`0x66188463`). Shared injected/WalletConnect single and
batch ingress rejects non-canonical known calls before signer dispatch, in
addition to the existing review UI checks. This applies independently of account
or password type. It does not recursively validate arbitrary wrapper calldata
or make unknown selectors safe. Contract creation is exempt from ABI-call
interpretation. No new secrets, permissions, storage keys, or signing transports.
See [local evidence and manual QA](../LEGACY_APPROVAL_PADDING.md).

### Public DeFi debt accounting

Only net position and portfolio USD totals accept signed finite values, bounded to the existing USD magnitude ceiling. Individual wallet-token, supply, reward and debt legs remain non-negative; explicit provider loan/borrow direction owns classification, not symbol or arbitrary lending text. Each debt collection retains the existing 50-leg bound, chain/address validation and safe image/navigation policies. Cache V4 invalidates disposable old gross-valued snapshots through the existing reset-aware pruner. No secrets, signing routes, message audiences, permissions or credential storage change.

Safe accounts without local owners may hold unsigned dapp transaction drafts
for review; draft creation is not approval authority. Blocked configurations
still reject creation. Injected Safe signature requests can enter the durable
review queue but remain excluded from direct signing and release; the disabled
UI action does not replace backend enforcement. No signature, submission, or
ERC-5792 acknowledgement occurs from queuing alone.
