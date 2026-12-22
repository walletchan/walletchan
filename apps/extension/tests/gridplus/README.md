# GridPlus regression coverage

`buildTargets.test.ts` verifies the default Chrome signer, Firefox exclusion and opt-in simulator relay.

Run with `pnpm exec tsx --test tests/gridplus/*.test.ts` from the extension package.
The security runner discovers this directory automatically.

`verification.test.ts` covers released paths, exact persisted codecs, credential substitution, real personal/EIP-712/transaction signer recovery, changed bytes and cancellation with late results. `client.test.ts` checks saved relay selection and disabled/locked/unpaired/wrong-wallet refusal and late account/credential changes. `credentials.test.ts` checks custom relay validation and encryption, master mutation, agent access and teardown. `sdk.test.ts` exercises patched retry, device response codes, relay errors, logging and body deadlines. `errors.test.ts` checks setup and signing messages, unknown failures and isolation from pairing recovery. `signingBytes.test.ts` exercises both SDK builds against personal message frames, CBOR payloads, Safe transaction hashes, signature recovery, arrays and oversized typed-data prehashes. The shared `offscreenHarness.ts` intercepts SDK calls for decoder and signing tests. Nested array tests verify generic request bytes and synthetic responses, structured Permit2 routing and no retry on device errors. The packaged runtime QA script checks the authenticated bridge and browser CBOR encoding through real setup/signing UI. Device/simulator smoke is separate acceptance evidence; simulator results do not validate real firmware or physical displays.

`decoder.test.ts` covers canonical ABI binding, ambiguous selectors, display controls, exact RLP forwarding, firmware/size rejection, native-transfer preservation and authority revocation during ABI lookup, missing metadata and no weaker retry after device rejection. It independently parses recursive SDK RLP, checks ordering and target binding, and rejects altered grandchildren or over-depth definitions. `deviceReview.test.ts` checks partial coverage, raw signing, stale metadata and canonical ERC-7821 tuple review. Physical display acceptance remains outstanding.

`authorization.test.ts` checks independent viem authorization vectors, zero and
large nonces, changed chain/delegate/nonce, signature recovery, firmware refusal,
exact type-4 signing and post-device stale-nonce/session rejection.
`scripts/gridplus-7702-runtime-qa.ts` runs synthetic-device Set/Revoke and exact
batched self-call acceptance against a disposable Anvil chain. Its test delegate executes
native transfers and token calls, then checks rollback on a failing batch. Real-device acceptance remains separate.

`preferences.test.ts` covers legacy record compatibility, malformed flags, account-wide persistence, isolation from every other signer, exact pending-batch rejection, claim conflicts, write failures, local capability discovery on allowed chains, all-chain capability omission and injected/WalletConnect batch rejection. `client.test.ts` also checks disabled execution, ordinary-signing preservation, approval races and the final synchronous release guard.

`reconnect.test.ts` exercises master authorization, ticket expiry, cancellation,
device binding, wrong codes and replay. Run `scripts/gridplus-runtime-qa.ts`
with `--custom-relay --reconnect` against a disposable local simulator only.
This clears the simulator's pairing records. With `GRIDPLUS_QA_RPC` on local
Anvil it repeats recovery on a native transaction and verifies the receipt.
