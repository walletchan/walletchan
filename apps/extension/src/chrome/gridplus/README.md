# GridPlus transport audit domain

Chromium builds include GridPlus by default. Firefox excludes the signing transport.

- `lib/gridPlusRelay.ts` validates relay URLs across setup, credential decoding and offscreen. Pairing keys are scoped to a device ID and relay.
- `codecs.ts` and `derivation.ts` validate exact account/credential records and released Ethereum paths.
- `repository.ts` owns versioned `gridplusPairings`, general-vault-key encryption, purpose/identity binding and master-recovery checks. Missing on older installs is empty; invalid records fail closed.
- `accountHandlers.ts` stages surface/epoch-bound pairing, verifies imported paths against the device and atomically commits accounts plus encrypted credentials. Existing-wallet pairing is master-only. Fresh onboarding uses the separate document-bound memory stage in `setupAuthorization.ts`.
- `operation.ts` serializes upstream operations. Cancellation rejects promptly, drops late results and holds the slot until upstream settles.
- `errors.ts` maps SDK device and transport failures to a closed set of codes. Only those codes cross the offscreen channel on failure. The background selects fixed messages for setup, reconnect and signing. Only an explicit unpaired connection offers recovery.
- `sdk.ts` is a background proxy into the existing authenticated hardware offscreen document. SDK state remains transient; only the static pairing credential is encrypted in persistent storage.
- `client.ts` requires a coherent live signing session, pinned wallet UID, exact account/path and current credential generation.
- `signing.ts` prepares reviewed bytes, resolves bounded ABI metadata inside the operation and rechecks authority before prompting. Missing metadata sends the full raw calldata to the device after normal wallet confirmation. A failed decoded signing request is never retried without decoding.
- `decoder.ts` validates canonical ABI/calldata binding and pinned firmware size budgets. Offscreen compiles the selected function into the SDK RLP decoder without automatic SDK network lookup.
- `deviceReview.ts` resolves bounded recursive multicall, Safe CALL and wallet-side ERC-7821 details and pins the selected metadata.
- `verification.ts` recovers every returned signature before normal broadcast or release; digest-only transaction fallback stays disabled.
- `unavailable.ts` is the fail-closed build boundary; public codecs remain available in Firefox builds.

`offscreen/gridplusClient.ts` is the sole runtime SDK import. Its listener verifies the exact background sender. No SDK material reaches UI/provider messages. The pinned SDK patch bounds relay responses/deadlines, rejects redirects and honors zero retries. The SDK can prehash oversized EIP-712 requests on supported firmware. For reachable multidimensional arrays, offscreen checks the EIP-712 preimage against the original digest and selects generic Keccak signing before any prompt. The background still verifies the original digest and signer. Build transforms retain CSP-safe dependency behavior without dynamic code generation.

Safe approval/execution reuses these primitives. Chromium builds also route Privacy Pools, built-in swaps/bridges, staking, cleanup, token gas, sponsorship and ERC-7715 through existing coordinators and guarded internal typed-data signing. `signPreparedGridPlusTransaction` reuses device review and signature verification without sending the child transaction. Raw eth_sign and batch force inclusion stay disabled; manual acceptance is documented in `_docs/GRIDPLUS.md`. Tests: `tests/gridplus/README.md`.

`onboarding.ts` consumes an empty-wallet stage once, initializes the normal vault
through the marker lifecycle, then reuses the master-only importer. Stage custody
never enters React or storage before encryption. The live onboarding keepalive
port revokes document authority on close; failure uses normal partial-wallet
rollback. Tests cover empty-wallet gating, document/epoch/TTL revocation, ticket
replay, credential failure, marker replacement and changed device output.

`authorization.ts` owns the chain-specific preimage codec, firmware >=0.18.9
policy and recovered authorization tuple. `signing.ts` exposes internal
authorization signing and type-4 signing through the existing offscreen transport.
The shared EOA adapter pins an auth epoch across both approvals; post-device
nonce checks reject stale envelopes. Encodings 6/7 retain full payload and
decoder limits. See `tests/gridplus/authorization.test.ts` and `tests/eoaExecution/`.

`executionPolicy.ts` owns the account-wide 7702 opt-out and in-process revision guards. `preferences.ts` owns trusted-UI mutation and the claimed disable-and-reject batch action. Missing `eip7702Disabled` preserves enabled behavior. Normal signing and zero-address delegation revocation remain available.

`reconnect.ts` restores device trust using the saved key, device ID and relay.
The trusted `gridPlusReconnect` route requires a live master session. Tickets in
`transientState.ts` are document-bound, expire after two minutes and are cleared
on session teardown. Recovery verifies both wallet UID and derived address.
It has no import, credential update, signing or broadcast step.
