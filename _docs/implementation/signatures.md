# Signature intake and validation

## Bankr typed-data chain IDs

`chrome/bankr/typedData.ts` normalizes decimal/hex string `domain.chainId` before
the existing bounded Bankr signing transport. Values must be positive safe JSON
integers; null, malformed, fractional, and unsafe IDs fail locally. An omitted
chain ID stays omitted. Normalization clones only the changed domain and preserves
the EIP-712 digest and existing signer recovery. Local and Ledger paths are unchanged.
`/test#typed-data-chain-id` provides V3/V4 JSON/object decimal, hex, and numeric
controls with original-payload signature verification, plus Bankr-specific
fractional/unsafe rejection cases.

## Signature Request Handling

Signature support differs by account type:

| Account Type | Signature Support                           |
| ------------ | ------------------------------------------- |
| Private Key  | ✅ Full support (sign locally with viem)    |
| Seed Phrase  | ✅ Full support (sign locally with viem)    |
| Ledger       | ✅ Personal sign + supported EIP-712        |
| Trezor       | ✅ Personal sign + supported EIP-712        |
| Impersonator | ❌ Disabled (view-only)                     |
| Safe         | ❌ EOA-style message signing is unsupported |
| Bankr API    | ✅ Via `/wallet/sign` API                   |

When dapps request signatures, the extension displays the request details.
Private Key and Seed Phrase accounts sign locally with viem, Ledger and Trezor
accounts sign supported requests on-device, and impersonator and Safe accounts
can only reject. Optional Bankr accounts sign through the `/wallet/sign` API
endpoint.

### Supported Signature Methods

| Method                 | Description                      |
| ---------------------- | -------------------------------- |
| `personal_sign`        | Sign a plain text message        |
| `eth_sign`             | Sign arbitrary data (deprecated) |
| `eth_signTypedData`    | Sign typed data (EIP-712)        |
| `eth_signTypedData_v3` | Sign typed data v3               |
| `eth_signTypedData_v4` | Sign typed data v4               |

### Flow

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                      Signature Request Flow                                  │
│                                                                             │
│  1. Dapp calls personal_sign, eth_signTypedData_v4, etc.                    │
│  2. Impersonator creates pending promise with sigId                         │
│  3. Request forwarded to background via content script                      │
│  4. Background stores in pendingSignatureRequests storage                   │
│  5. Popup/sidepanel shows SignatureRequestConfirmation                      │
│  6. User action depends on account type:                                    │
│     ┌─────────────────────────────────────────────────────────────────┐    │
│     │  Bankr API Account:                                              │    │
│     │    - SIGN and REJECT buttons shown                               │    │
│     │    - Sign: Calls POST /wallet/sign with message/typedData        │    │
│     │    - Signature returned to dapp                                  │    │
│     ├─────────────────────────────────────────────────────────────────┤    │
│     │  Private Key / Seed Phrase Account:                              │    │
│     │    - SIGN and REJECT buttons shown                               │    │
│     │    - Sign: Signs message locally using viem                      │    │
│     │    - Signature returned to dapp                                  │    │
│     └─────────────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────────────────┘
```

### UI Display

The SignatureRequestConfirmation component shows:

- The standard request header and shared combined-queue controls
- Centered requesting-app identity via `RequestIdentity`
- A plain-language signature summary before any raw data
- Readable personal-message, SIWE, clear-signed, delegation, or structured
  EIP-712 fields as the primary content
- Network, method, raw payload/parameters, typed-data domain/types, and hashes
  under the shared Advanced details disclosure
- The same compact `Signing with` footer geometry as transaction requests
- Secondary Reject and amber `brand` Sign actions in `StickyActionBar`

The flat `SignatureRequestConfirmation.tsx` path is a compatibility facade. The
implementation and presentation modules live in
`components/SignatureConfirmation/`; they compose `ConfirmationScreen`,
`RequestConfirmation/QueueNavigation`, `RequestIdentity`, `StickyActionBar`,
and `shared/LabeledAddressPopover` instead of cloning transaction markup.

External ERC-7710 `Delegation` typed-data requests are rejected before they are
stored as pending signatures. Dapps must use ERC-7715 permission methods
instead; WalletChan-generated delegation signing must stay on an internal path.

**For Bankr API Accounts:**

- Sign button (yellow): Signs via `/wallet/sign` API
- Reject button (white/secondary): Cancels the request

**For Private Key / Seed Phrase Accounts:**

- Sign button (yellow): Signs the message locally
- Reject button (white/secondary): Cancels the request

### SIWE Validation and Display

`personal_sign` messages that match EIP-4361 ("Sign-In With Ethereum") are parsed
with `src/lib/siwe` and rendered by `SiweMessageDisplay` instead of the generic
raw-message block.

**Human-readable display:**

- "Sign in to {domain}" summary followed by the SIWE statement
- URI, issued/expiration times, request ID, nonce, and resources without
  repeating the already-visible requesting site, pinned signer, or network
- Validation status and issue list
- Raw SIWE message and request parameters inside shared Advanced details

**Validation performed:**

1. EIP-4361 required structure and field ordering
2. Domain, address, URI, version, chain ID, nonce, and RFC 3339 timestamps
   - Nonce warnings use a 32-bit estimated-entropy floor plus explicit common,
     sequential, repeated-run, and repeated-pattern checks. Long random hex
     values are evaluated by their distribution rather than a length-dependent
     unique-character ratio.
3. Expiration / not-before timing
4. Message domain ↔ URI host consistency
5. Connected site origin, connected chain, and signing account match. For
   dapp-originated requests, SIWE uses the Chrome-attested `sender.origin`
   captured as `senderOrigin` when available, falling back to the persisted
   request origin for legacy entries and WalletConnect peers.

Validation is run in the UI for user review and again in
`signatures/confirmationPolicy.ts` before signing for every signing-capable
account type. Both the local and Bankr confirmation handlers consume this same
preflight, so request presence, pinned-account resolution, raw ERC-7710 rejection, signer
matching, and SIWE origin checks cannot drift between transports. If a SIWE
message has validation errors, the Sign button stays disabled until the user
opens the sticky decision-bar warning popover and checks its explicit
acknowledgement checkbox. Confirmation then sends the extension-only `allowUnsafeSiwe`
confirmation flag so the background handler can skip SIWE validation for that
request. The dapp-supplied signer parameter must still match the pinned account;
that check is separate from SIWE validation and is not bypassable.

### Combined Navigation

When both transaction and signature requests are pending:

- Counter shows combined total (e.g., "1/3" for 2 tx + 1 sig)
- Transaction requests appear first in the list
- Navigation arrows allow moving between all request types
- "Reject all" uses App's global queue handler and rejects transactions,
  batches, signatures, permissions, and a cross-dapp batch represented by the
  combined counter
- Pending list shows both types with TX/SIG badges

### EIP-712 Validation (v1.4.0+)

Before storing or displaying EIP-712 signature requests, typed data is validated to prevent malicious attacks.

**When**: Before storing in `pendingSignatureRequests`
**Methods validated**: `eth_signTypedData_v3`, `eth_signTypedData_v4`
**Location**: `transactions/requestIntake.ts:handleSignatureRequest()`

**Checks performed**:

1. Schema structure (domain, types, primaryType, message fields exist)
2. Circular reference detection (DFS traversal)
3. Nesting depth limit (50 levels maximum)
4. Type definition conformance (all referenced types exist and are valid)
5. External requests cannot use the signer or any stored direct signing EOA as
   `domain.verifyingContract` (case-insensitive), regardless of primary type,
   calldata, delegation settings, or request origin labels.

`signatures/externalTypedData.ts` follows MetaMask's EOA-only internal-account
filter: it supplies stored PK, seed, Ledger, and Bankr addresses plus the pinned
signer to the pure validator. Imported Safe and view-only records do not add
protected addresses. Injected intake and WalletConnect
both enforce this before persistence. Shared confirmation repeats it for PK,
seed, Ledger, and Bankr, including requests persisted by older builds; the SIWE
override cannot bypass it. Final signature release rechecks under the wallet
operation lock to catch another account imported during signing. The content
bridge also suppresses early request-surface opening for a signer-domain match,
without receiving the wallet's other account addresses.

The external confirmation/release policy also rejects deprecated `eth_sign` and
unversioned `eth_signTypedData` requests persisted by older builds, matching
current provider intake. This prevents the legacy typed-data alias accepted by
low-level signers from bypassing V3/V4 protection. EIP-712 field definitions are
validated before delegation inspection or graph traversal so malformed fields
produce a normal rejection rather than throwing from the validator.
If Ledger signing completes but final authority validation rejects release,
the pending request is removed so the background publishes the rejection to
the dapp. Pre-sign device/session failures retain the existing retry behavior.
The injected provider classifies the account-domain policy error as an expected
signature rejection (fallback code 4001), reusing its existing quiet rejection
logging path. Genuine signer/transport failures continue to produce warnings.

This blocks `PackedUserOperation` execution-signature phishing against imported
or already-delegated EOAs, along with other self-verifying account formats.
External owner signatures with an imported Safe as the verifier remain supported;
there is no primary-type exemption, so `SafeTx` cannot bypass a protected EOA
match. Internal fee-token UserOperation construction and Safe-owner approvals
use their separate signing paths and remain available. No origin string or `trustedInternal` flag
bypasses this policy on the generic signature-request path.

**On validation failure**:

- Console error with details logged
- Background writes error to `chrome.storage.local` under `sigResult:{sigId}` so the content script picks it up
- Injected and WalletConnect errors retain `Data must conform to EIP-712 schema`
  and append the specific validator reason plus caller-owned request context:
  method, origin, payload format, primary type, domain and a schema summary.
  `signatures/eip712/diagnostics.ts` bounds each string to 160 characters,
  summarizes at most eight types/eight fields each, and caps the whole error at
  4096 characters. It excludes message values, extra payload fields and wallet
  state. Raw ERC-7710 rejection keeps its exact existing guidance.
- No popup shown
- Request not stored in pending signature requests

`eip712Validator.ts` is the stable policy-free facade. Validation ownership is
split under `signatures/eip712/` across `validator.ts` (bounded orchestration),
`delegationPolicy.ts` (raw delegation rejection), `accountDomainPolicy.ts`
(internal-account verifying-contract rejection), `schemaValidation.ts` (pure
graph/type checks), and `sanitization.ts` (schema-only projection). Request
intake owns only the integration and durable rejection result.

Struct type names accept colon-separated identifier segments, including nested
struct references and their arrays, without dapp or origin exceptions. The
ordinary schema checks require a declared own primary type. Identifier restrictions,
own type references, graph/depth bounds, delegation and account-domain checks
apply equally to ordinary and namespaced requests. No compatibility denylist,
secondary hashing implementation or signing-payload rewriting is used.

The extension pins released viem 2.58.8 without an encoder patch. Upstream fixed
dependency parsing in 2.57.12 and colon-containing names in 2.57.17. Dependency
resolution strips only array suffixes and preserves full struct names; wallet
validation still requires own schema properties. Local signing, displayed viem
digests, Trezor hashes and hardware/remote signature recovery all consume the
same corrected encoder. Ledger's SDK uses canonical full-name schema encoding.
Remote/hardware responses still must recover to the pinned account against the
correct digest; an incompatible signer fails closed.

The released upgrade increases the background bundle from about 4.36 MB to
4.78 MB. Its component budget is 4.75 MiB (previously 4.25 MiB);
the overall package, prover artifact/worker, memory, runtime and concurrency
budgets are unchanged.

The SDK-shaped Hyperliquid fixture verifies V3/V4 object/JSON requests and unchanged
viem/ethers digests; all five signer types are covered through confirmation/release
with mocked signer I/O and both master and agent factors. Generic regressions
require different child schemas to hash differently even with empty arrays, and
agree with ethers plus the clear-signing type encoding. Prefix aliases cannot
change the digest; a remote signature over the previous incorrect digest is
rejected. Live site and hardware acceptance require separate QA.

**Files**: `eip712Validator.ts` (stable facade),
`signatures/eip712/` (validation policy),
`transactions/requestIntake.ts` (integration)
