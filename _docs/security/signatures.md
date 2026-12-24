# EIP-712 and SIWE checks

## Keycard Shell

The worker builds EIP-4527 requests only from the existing signing paths.
One live attempt owns the extension-created tab and its top-level port. A
random request UUID, the wallet session and a ten-minute deadline bound the
exchange. Disconnect, lock or expiry ends the attempt. Camera frames stay
local. A mismatched response can be scanned again while the attempt is live.

Treat QR data as untrusted. The worker re-derives selected public addresses
before import. A source fingerprint is only a routing hint. On signing,
check the echoed UUID, signature scalars and recovery value including the
legacy chain ID. Recover the pinned address against the exact reviewed
digest. Recheck typed data after JSON conversion and never substitute a
blind hash. Keep the existing account and authorization checks before
signature release or broadcast. No signing secrets or card PIN enter the wallet.

## EIP-712 Signature Request Validation

**Files**: stable facade `apps/extension/src/chrome/eip712Validator.ts`; pure
policy implementation `apps/extension/src/chrome/signatures/eip712/`
**Added**: v1.4.0

All `eth_signTypedData_v3` and `eth_signTypedData_v4` requests are validated before processing to prevent denial-of-service attacks from malicious dapps.

### Validation Rules

| Check               | Limit                                         | Purpose                                                 |
| ------------------- | --------------------------------------------- | ------------------------------------------------------- |
| Nesting depth       | 50 levels                                     | Prevent stack overflow and DoS from deeply nested types |
| Circular references | None allowed                                  | Prevent infinite recursion in type resolution           |
| Schema structure    | Must have domain, types, primaryType, message | EIP-712 conformance                                     |
| Type definitions    | All referenced types must exist               | Prevent undefined type errors                           |
| Account domain | External V3/V4 verifying contract cannot equal the signer or any stored direct signing EOA | Prevent account execution signatures disguised as messages |

### Attack Scenarios Blocked

1. **Deep nesting DoS**: 60,825 nested types attempting to crash extension
2. **Circular reference DoS**: Types referencing themselves causing infinite loops
3. **Malformed schemas**: Invalid JSON or missing required fields
4. **Account execution-signature phishing**: `PackedUserOperation` and other
   account-domain typed data cannot be signed via generic dapp requests. The
   check is independent of local delegation settings: imported keys retain
   onchain EIP-7702 authority. It covers PK, seed, Ledger, and Bankr EOAs and V3/V4,
   without requiring particular primary types, calldata fields, or RPC probes.

`signatures/externalTypedData.ts` loads the current account list only in the
background and filters to direct signing accounts, matching MetaMask's EOA-only
policy. Safe and view-only records do not add protected addresses; the pinned
signer is always protected. An imported Safe can remain a verifier for external
owner `SafeTx` signatures. There is no `SafeTx` primary-type exemption for EOAs.
General signer classification comes from the exhaustive
`accounts/accountTypePolicy.ts:ACCOUNT_TYPE_CAPABILITIES` table, shared by
pending-account resolution and WalletConnect. A new `AccountType` must declare
its capability row; derived signer types must not be replaced with handwritten
unions or fallback-to-true logic. Direct signing EOAs, including hardware and
remote signers, must enter this protection through the shared guard. A capability
row is classification only: keep auth/session, signer dispatch, and final-release
authorization checks. Review Safe's separate capability matrix when extending
account support. The compiler regression in `tests/accounts/accountTypePolicy.test.ts`
protects missing-row detection and signer-type derivation.
Injected and WalletConnect intake enforce the policy before pending
storage; shared confirmation enforces it for all four signer types and old
pending records, before credential access or device/API calls. Final release
rechecks under the wallet-secret operation lock for account-import races.
Deprecated `eth_sign` and unversioned `eth_signTypedData` are rejected at this
shared boundary too, including old pending records; low-level compatibility
signers must not turn the unversioned alias into a policy bypass. Malformed
field definitions are rejected before delegation/graph inspection, and graph
checks short-circuit on failure.
Ledger final-release authorization failures discard the signature and remove
the pending record, allowing the background to publish a terminal rejection;
pre-sign device/session failures remain retryable.
Neither a spoofed origin/internal label nor the SIWE override grants an exemption.
The content bridge checks the supplied signer only for early surface suppression;
the complete account list is never disclosed to it. Reviewed internal UserOperation
and Safe-owner signing remain separate from this external-request boundary.
No storage keys, secret formats, or signing capabilities are added.

### Validation Flow

```
handleSignatureRequest() → validateEIP712TypedData()
  ├─ Check method (only v3/v4)
  ├─ Parse typed data
  ├─ Validate schema structure
  ├─ Detect circular references (DFS)
  ├─ Check nesting depth
  └─ Validate type definitions
     ↓
if invalid: console.error() + return error to dapp + no popup
if valid: continue to normal flow
```

### Console Logging

Injected validation failures warn with the same bounded diagnostic returned to
the requesting dapp; WalletConnect returns the shared diagnostic too. It includes
the validator reason, method, origin, payload format, primary type, domain and
up to eight types/eight fields per type. Strings are control-character stripped
and capped at 160 characters; the total error is capped at 4096 characters.
Message values, arbitrary extra payload fields, wallet state and credentials
are excluded. Oversized strings are not parsed again for diagnostics. Raw
ERC-7710 rejection retains its exact guidance.

Struct names allow colon-separated identifier segments generically, without
dapp/origin exceptions or name rewriting, including nested references and arrays.
The primary type and referenced struct types must have own schema definitions.
The extension pins released viem 2.58.8 without a local encoder patch. Its parser
strips only array suffixes during dependency lookup, preserving full names rather
than omitting child definitions or incorporating unrelated namespace prefixes.
Existing own-property validation rejects inherited definitions. Signature
display/hashing, local signing and hardware/remote recovery use this dependency. Regression
tests require distinct child schemas to hash differently even with empty arrays,
and agree with ethers and clear-signing type encoding. Remote/hardware signatures
over an incompatible digest cannot pass pinned-account recovery. No namespaced
compatibility restriction or duplicate hashing implementation is added to validation.
Field-name restrictions, own-property resolution, graph/depth bounds, raw
delegation rejection and external account-domain protection remain enforced.

---

## SIWE Signature Request Validation

**Files**:

- `apps/extension/src/lib/siwe/*`
- `apps/extension/src/components/SiweMessageDisplay.tsx`
- `apps/extension/src/components/SiweValidationIssues.tsx`
- `apps/extension/src/chrome/signatures/confirmationPolicy.ts`
- `apps/extension/src/chrome/signatures/confirmationHandlers.ts`

All `personal_sign` messages that match the EIP-4361 SIWE header are parsed and
validated before signing. The popup shows a human-readable auth review, while
`signatures/confirmationPolicy.ts` repeats the same validation at confirm time
for Bankr, private-key, seed-phrase, Ledger, and Trezor accounts. Every signing
handler shares that preflight rather than maintaining parallel security
checks.

### Blocking Checks

| Check | Purpose |
| --- | --- |
| Required SIWE fields and field order | Prevent malformed auth messages from being presented as valid logins |
| Account address matches pinned signing account | Prevent signing a login for a different address |
| SIWE chain ID matches connected chain ID | Prevent chain-confusion login messages |
| SIWE domain matches the connected site origin | Prevent a site from requesting login to another domain |
| Expiration / not-before validity | Prevent expired or not-yet-valid login messages |

Warnings such as missing expiration, weak nonce, old issued-at time, insecure
HTTP URI, or non-checksummed address remain visible in the UI but do not block
signing unless they become validation errors.
Nonce weakness uses a 32-bit estimated Shannon-entropy floor together with
explicit common-prefix, sequential-prefix, repeated-run, and repeated-pattern
checks. It does not use a unique-character percentage, which would
systematically misclassify long random hexadecimal nonces.

Users can bypass SIWE validation errors only from the extension UI by opening
the sticky decision-bar warning popover and explicitly checking its
acknowledgement checkbox. This sends `allowUnsafeSiwe` on the extension-only
`confirmSignatureRequest` message and skips only the SIWE validation pass. The
stored pending request, pinned account binding, account type,
and dapp-supplied signer parameter checks still run and are not bypassable by
the SIWE override.

### Validation Flow

```
SignatureRequestConfirmation → analyzeSiweMessage()
  ├─ Display human-readable auth summary
  ├─ Show validation issues
  └─ Require the explicit warning checkbox before signing through errors

handleConfirmSignatureRequest*() → prepareSignatureConfirmation()
  ├─ Re-parse raw personal_sign message
  ├─ Bind to pinned account address, request origin, and request chain ID
  ├─ Reject signing on validation errors unless extension UI override is set
  └─ Revalidate account, origin/WalletConnect, and Bankr credential authority
     after signing and before releasing the signature capability
```

---

## WalletConnect account authorization

Only a trusted wallet UI with live master authority can import or replace a
session binding. The approved CAIP-10 account, namespace, chain and method
must match together. Check the current binding and session again at dispatch.
The account stores a digest of the session topic. Neither a displayed wallet
name nor an address supplied by the UI proves authority.

Verify remote EOA signatures against the reviewed message and pinned address
before the shared signature release checks. A remote transaction response
can be lost after broadcast. Never replay the request automatically.

WalletConnect batches must preserve the reviewed execution mode and reject
mandatory capabilities the adapter cannot deliver. Before each call, verify
the pinned session and revalidate the dapp permission. Poll remote status
only for the saved binding. Master-approved reconnect can transfer pending
batch IDs captured at account selection to the same account’s new session
with a matching chain and status grant. Keep remote IDs out of dapp responses and verify
receipts against the configured chain. Interrupted requests never resume by submitting
another signature or transaction. A known hash permits read-only tracking.
