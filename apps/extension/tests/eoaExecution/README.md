# Shared EOA execution coverage

`authorization.test.ts` exercises unchanged delegation, repair, custom-delegate refusal, RPC failure, post-device delegation changes, and explicit Set/Revoke nonce/gas preparation with injected signing boundaries. GridPlus protocol/signature and device-wait races are exercised in `tests/gridplus/authorization.test.ts`; local and other wallet regressions remain in their existing domains.

`signer.test.ts` verifies local-key forwarding, device-only credential selection,
shared auth-epoch binding and rejection of unsupported signer/account types.

`featureSigning.test.ts` covers token-gas device dispatch, bundler nonce semantics,
sender mismatch, stale/locked device sessions and unchanged local/Bankr paths.
The opt-in policy matrix covers every account type and shared execution feature.
