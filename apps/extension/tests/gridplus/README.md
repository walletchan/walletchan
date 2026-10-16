# GridPlus regression coverage

Run with `pnpm exec tsx --test tests/gridplus/*.test.ts` from the extension package.
The security runner discovers this directory automatically.

`verification.test.ts` covers released paths, exact persisted codecs, credential substitution, real personal/EIP-712/transaction signer recovery, changed bytes and cancellation with late results. `client.test.ts` checks disabled/locked/unpaired/wrong-wallet refusal and late account/credential changes. `credentials.test.ts` checks encrypted master mutation, agent access and teardown. `sdk.test.ts` exercises patched retry, response and body-deadline behavior. The packaged runtime QA script checks the authenticated bridge and browser CBOR encoding through real setup/signing UI. Device/simulator smoke is separate acceptance evidence; simulator results do not validate real firmware or physical displays.
