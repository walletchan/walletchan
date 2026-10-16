# GridPlus transport audit domain

Experimental Chromium integration, enabled only by `VITE_GRIDPLUS_ENABLED=true`.

- `codecs.ts` and `derivation.ts` validate exact account/credential records and released Ethereum paths.
- `repository.ts` owns versioned `gridplusPairings`, general-vault-key encryption, purpose/identity binding and master-recovery checks. Missing on older installs is empty; invalid records fail closed.
- `accountHandlers.ts` stages surface/epoch-bound pairing, verifies imported paths against the device and atomically commits accounts plus encrypted credentials. Existing-wallet pairing is master-only. Fresh onboarding uses the separate document-bound memory stage in `setupAuthorization.ts`.
- `operation.ts` serializes upstream operations. Cancellation rejects promptly, drops late results and holds the slot until upstream settles.
- `sdk.ts` is a background proxy into the existing authenticated hardware offscreen document. SDK state remains transient; only the static pairing credential is encrypted in persistent storage.
- `client.ts` requires a coherent live signing session, pinned wallet UID, exact account/path and current credential generation.
- `signing.ts` prepares reviewed bytes, resolves bounded ABI metadata inside the operation and rechecks authority before prompting. Missing metadata selects full raw-calldata review before device approval; a failed decoded signing request is never retried without decoding.
- `decoder.ts` validates canonical ABI/calldata binding and pinned firmware size budgets. Offscreen compiles the selected function into the SDK RLP decoder without automatic SDK network lookup. Nested call bytes remain opaque.
- `verification.ts` recovers every returned signature before normal broadcast or release; digest-only transaction fallback stays disabled.
- `unavailable.ts` is the fail-closed build boundary; public codecs remain available in disabled/Firefox builds.

`offscreen/gridplusClient.ts` is the sole runtime SDK import. Its listener verifies the exact background sender. No SDK material reaches UI/provider messages. The pinned SDK patch bounds relay responses/deadlines, rejects redirects, honors zero retries and disables typed-data hash-only fallback. Build transforms retain CSP-safe dependency behavior without dynamic code generation.

Safe approval/execution reuses these primitives. Privacy Pools mutations and the advanced capabilities documented in `_docs/GRIDPLUS.md` remain disabled pending acceptance. Tests: `tests/gridplus/README.md`.

`onboarding.ts` consumes an empty-wallet stage once, initializes the normal vault
through the marker lifecycle, then reuses the master-only importer. Stage custody
never enters React or storage before encryption. The live onboarding keepalive
port revokes document authority on close; failure uses normal partial-wallet
rollback. Tests cover empty-wallet gating, document/epoch/TTL revocation, ticket
replay, credential failure, marker replacement and changed device output.
