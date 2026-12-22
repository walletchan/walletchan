# GridPlus Lattice1

Chromium builds include GridPlus and default to its hosted relay.
Firefox excludes setup and the signing transport. Physical Lattice1 and
SafeCard acceptance is still pending.

## Architecture

The existing hardware setup picker, account capability policy, pinned request
lifecycle, transaction review, broadcast, history and Safe execution owners are
reused. `chrome/gridplus/README.md` maps the new provider-specific code. The SDK
runs in the existing hardware offscreen document: a direct background bundle
exceeded the current background byte budget. The offscreen implementation passes
that budget without increasing it.

Background-to-offscreen requests use a targeted WindowClient `postMessage` and a
transferred MessageChannel. The offscreen listener accepts only the exact
extension service-worker script. Pairing private keys and transient SDK state
must not be sent through `runtime.sendMessage`, which broadcasts to extension
pages. Renderers receive only public setup metadata and addresses.

Each signing operation reconnects, checks the expected wallet/SafeCard UID and
firmware, and revalidates the live account, path, session epoch and credential
generation. Static pairing credentials are encrypted under the general vault key;
SDK session state is transient. Existing-wallet setup and account import are
master-only; fresh onboarding has the limited memory-stage authority below. Existing agent and
eligible passkey sessions can sign. Lock/expiry clears staged setup and invalidates
in-flight work. Cancellation suppresses late device results but does not dismiss
a device prompt; a second operation waits until the upstream call settles.
Immediately before broadcast, authority is checked again. Once submission starts,
cancellation cannot undo it or discard its result.

## Reconnect an existing account

When the Lattice1 forgets a pairing, choose **Reconnect GridPlus** from the
request. The wallet reuses the saved device ID and relay. Enter the code
shown on the device, then return to review. Confirm again to sign. This
requires master access and leaves existing accounts and credentials intact.
Network failures and a different wallet or SafeCard do not trigger pairing.
GridPlus dapp batches check connectivity before asynchronous handoff.

## Implemented scope and limits

- Existing-wallet Add Account: case-sensitive six-character device ID,
  6–8 character alphanumeric pairing code, standard/account/
  legacy Ethereum derivation, scan and multi-import. Reconnecting an existing
  device on the same relay reuses its encrypted pairing credential. Wallet/SafeCard identity is
  pinned per account. Last-account removal and wallet reset clean up credentials.
- `personal_sign` uses exact raw bytes. WalletChan normally passes structured
  EIP-712 data to the SDK. On supported firmware the SDK sends only the digest
  when payload size or field count exceeds device limits.
- For multidimensional arrays such as `uint256[][]`, SDK 4.0.0 cannot encode
  the fields faithfully. Before prompting, WalletChan sends the EIP-712 prefix
  `0x1901`, domain separator and message hash for generic Keccak signing.
  The device receives hashes in place of readable fields. Single-dimensional
  arrays retain structured review. No device error triggers a second attempt.
  WalletChan verifies each signature against the original message and selected account.
- Contract transactions resolve an ABI through WalletChan's bounded Sourcify
  owner, require one selector match and canonical calldata round-trip, and attach
  the SDK's RLP decoder to the exact serialized transaction. Compilation occurs
  in offscreen; renderer-supplied ABI/decoder inputs are not accepted. Firmware
  0.15+ is required. Firmware and decoder coverage are determined at signing.
  Confirm proceeds directly to device approval even for opaque bytes. Decoder failures, oversize requests and changes
  to reviewed metadata abort the operation. There is no digest-only retry.
  On firmware 0.16+ the SDK definition can contain three nested levels
  of same-target multicall and Safe execTransaction CALL. Limit the tree to
  eight inner calls. Unsupported layouts and delegatecall stay opaque.
  For plain ERC-7821 zero-value self-batches the wallet re-encodes the exact
  call array, shows each target, value and call in order, and pins available
  ABI metadata. The device decoder covers only the outer execute function.
  Verify the physical display
  before relying on these formats. ABI names provide no assurance of safety.
- Legacy and EIP-1559 transactions use existing preparation/native gas controls;
  signed bytes are reconstructed locally and recovered before broadcast. A
  legacy EIP-155 `v` must match the reviewed chain ID. Safe
  owner approvals and native-gas execution dispatch through the same primitives.
- Initial onboarding pairs and collects addresses before the password step; the
  pairing credential stays in background memory until the normal vault exists.
  For a forgotten pairing, use [Reconnect](#reconnect-an-existing-account)
  in the pending review. Recovery requires the saved pairing key.
- EIP-7702 explicit Set/Revoke, ERC-5792 batches (single, atomic and sequential),
  and cross-dapp atomic batching use the shared EOA execution signer in Chromium
  builds. Creating an authorization or signing a type-4 envelope requires live
  firmware 0.18.9 or later. Installed delegation can execute ordinary EIP-1559
  self-calls without another authorization. Device ABI/size limits still apply.
- Chromium builds also enable built-in swaps/bridges, staking, approval cleanup,
  Privacy Pools single and multi-exit execution, token-paid gas (including Safe
  execution), sponsored transfers and ERC-7715 permissions. Native batches reuse
  the same EOA executor; internal typed-data signatures use the existing guarded
  Lattice signer. Fee-token authorization uses the current EOA nonce because the
  bundler sends the outer transaction. Master-only permission/privacy policies,
  quote binding, device payload limits and final request/session checks remain.
  Single force inclusion uses the transaction decoder and recovered-signer checks
  for the OP Stack parent deposit or the Arbitrum child and parent approvals.
  The signed child is embedded in the Inbox call. Only the parent is broadcast.
  A change of pairing generation, wallet UID or path invalidates the operation.
  Raw `eth_sign` and batch force inclusion remain unsupported. These feature paths
  still require manual emulator and real-device acceptance.

These are implementation boundaries, not claims that every transaction, Safe,
WalletConnect, account-replacement or auth combination has passed device QA.

## Initial onboarding authority

Only the exact trusted top-level onboarding document, with a live onboarding
keepalive port, can start `gridPlusOnboardingBegin`. The wallet must have no
credentials, accounts, authoritative vault records, pairing residue or active
initialization marker. Public stage tickets are bound to Chrome's document ID,
the current auth epoch and a five-minute deadline. Other documents cannot scan,
pair, cancel or consume the ticket. Closing the document, backing out, lock/reset,
expiry or worker restart invalidates staged state. Stage creation writes no vault,
account, pairing or onboarding marker to storage.

After account selection, `gridPlusCompleteOnboarding` consumes the ticket once,
checks the password policy, and uses the existing marker-owned onboarding
initialization under the auth transition queue. It retires the previous
WalletConnect identity, initializes the normal general vault and rebinds the
consumed setup to the resulting live master epoch. The ordinary master-only
account importer then refreshes the wallet UID and re-exports each selected path
before atomically writing accounts and the encrypted pairing. Credential,
document, marker or device failures roll back an incomplete initialization;
already structurally committed wallets remain protected by the existing rollback
policy. The renderer receives only public selections and accounts.

## Local development

Run commands from the wallet repository root. The simulator is a separate local
service; no simulator dependency or external checkout is part of this repository.

```sh
# Default Chromium build using the production GridPlus relay
pnpm build:extension

# Test the normal build using Advanced → Relay URL on a disposable simulator
pnpm --filter @walletchan/extension exec tsx scripts/gridplus-runtime-qa.ts --custom-relay

# Alternatively, make loopback the default for the remaining simulator commands
VITE_GRIDPLUS_SIMULATOR=true pnpm build:extension
pnpm --filter @walletchan/extension exec tsx scripts/gridplus-runtime-qa.ts

# Fresh onboarding, followed by signature acceptance
GRIDPLUS_QA_ONBOARDING=1 pnpm --filter @walletchan/extension exec tsx scripts/gridplus-runtime-qa.ts
# Abandon before password: verify no credentials persist and the old ticket fails
GRIDPLUS_QA_ONBOARDING=1 GRIDPLUS_QA_ABORT=1 pnpm --filter @walletchan/extension exec tsx scripts/gridplus-runtime-qa.ts

# Optional transaction acceptance on a disposable Anvil chain (separate terminal)
anvil --host 127.0.0.1 --port 18545 --chain-id 31337 --silent
GRIDPLUS_QA_RPC=http://127.0.0.1:18545 pnpm --filter @walletchan/extension exec tsx scripts/gridplus-runtime-qa.ts
# Additional flags for the disposable RPC run (use a Prague-capable Anvil)
# GRIDPLUS_QA_AGENT=1 signs after agent lock/unlock.
# GRIDPLUS_QA_RAW=1 checks raw signing. Alternatively GRIDPLUS_QA_NESTED=1
# installs a local token fixture and supplies its ABI to the test worker.
# GRIDPLUS_QA_FAILURES=1 checks device rejection and stale nonce with raw or
# nested calls. Both check rejection before signing. The disposable nonce changes.
# GRIDPLUS_QA_7702=1 exercises delegation and revocation. Requires Forge.
# Combine with GRIDPLUS_QA_NESTED=1 in a master session for a real
# delegated self-batch with native and recursive token calls on Anvil.
# Standalone synthetic signer and executor test, including a reverting batch
pnpm --filter @walletchan/extension exec tsx scripts/gridplus-7702-runtime-qa.ts
```

Load `apps/extension/build/` as an unpacked Chromium extension. For simulator QA,
open `http://127.0.0.1:9003/connection`, initialize its disposable default wallets,
then keep `/requests` open to approve signing. Device ID is `SD0001`; the default
index-zero Ethereum address is `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`.
Repeated fresh profiles consume the simulator's ten pairing slots; restart its
process when the pairing limit is reached. This is a publicly known test seed. Never fund it with real assets.

For a normal build, append `--custom-relay` to each `gridplus-runtime-qa.ts`
invocation. Add `--reconnect` only on a disposable simulator.
That test clears its saved pairings.

The simulator build flag selects a fixed loopback relay URL in `externalUrls.ts`.
It is independent of Vite development mode so an optimized test build can be
exercised. Store/distribution packaging refuses the simulator flag. Rebuild with
the simulator flag absent before creating normal release artifacts.

### Withdrawing optional features

In Chromium builds set `VITE_GRIDPLUS_DISABLE` to a comma-separated list of
`erc5792Batch`, `crossDappBatch`, `erc7715`, `feeTokenExecution`,
`sponsoredTransfer`, `directSwap` (includes bridges and staking),
`privacyPoolsSingleTransaction`, `privacyPoolsMultiExit` or
`approvalCleanupMutation`. Unknown names fail the build. Related routes may
need multiple capabilities. Public multi-exit needs single-transaction Privacy
Pools, multi-exit and ERC-5792 support together. Basic signing and explicit Revoke remain available.
An account opt-out or a switch to Firefox leaves existing delegations onchain.
Before withdrawing the integration, use Revoke on each affected chain in an
enabled build and verify removal onchain. Retain encrypted pairing records.

## SDK/dependency review

`gridplus-sdk@4.0.0` is pinned. Its checked-in pnpm patch:

- preserves a single zero byte (`0x00`) in `personal_sign` messages and EIP-712
  dynamic `bytes` fields for both device display and digest calculation. The
  shared integer and transaction encoders are unchanged.
- registers the actual bundled BigNumber constructor with CBOR so browser
  identifier renaming cannot change numeric typed-data fields;
- distinguishes connection failures from deadlines without reporting relay content
  and removes the SDK's signing error log, which included the signing payload.
- honors `retryCount: 0` and propagates the configured connect timeout;
- forbids relay redirects, ambient credentials and referrers;
- bounds response length to 1 MiB, including streamed bodies, with the abort
  deadline covering the body read.

Build transforms replace lodash dynamic global discovery with `globalThis`,
limit dependency full-lodash memoize imports to that same function, and use the
existing ASN.1 constructor fallback instead of runtime code generation. Existing
CSP guards and byte budgets remain enforced. Review these transforms against any
SDK/dependency update; do not silently loosen CSP or package budgets.

During setup, Advanced → Relay URL can point to Lattice Connect. Leave it
blank for the build default. Use HTTPS or local HTTP, without credentials,
query strings or fragments. The encrypted pairing stores the custom URL.
A different endpoint requires a separate pairing. Relay failure never triggers
a switch to the cloud. To test a normal Chrome build against the local
simulator, append `--custom-relay` to the runtime QA command.

The SDK encrypts device protocol payloads. The relay still observes device
routing, client network metadata and request timing. Hardware private keys stay on the device.
Third-party/license notices are generated by the normal build. Full transitive
dependency/security review and real-device transport/firmware checks remain
release gates.

## Verification and remaining acceptance

Automated coverage lives in `tests/gridplus/`: exact signature recovery, changed
payload/signer rejection, legacy/EIP-1559 serialization, path/record validation,
master-only encrypted credential mutations, agent-key access, generation/epoch
revocation, cleanup, operation cancellation and patched transport bounds. The
full security suite also covers existing signer, Safe, request and WalletConnect
paths. The runtime QA script uses a disposable browser profile, exercises actual
pair/import and request confirmation, recovers signatures independently and
checks that pairing material is not broadcast to renderer listeners. Current
simulator acceptance covers fresh onboarding (including close-before-password
revocation/no-persistence), master-session setup/import, personal and EIP-712
requests, and a native transfer on local chain 31337 through the normal confirmation
UI, with a successful receipt and verified sender/recipient/value. Signing and local
transfer also pass after agent lock/unlock; pairing remains blocked for that session.

Before release, complete real Lattice1/SafeCard coverage, wrong-wallet and swapped
card tests, pairing revocation, device rejection, relay failure/timeout, lock/reset
races, master/agent/passkey restore and password rotation, all supported derivation
schemes, native/ERC-20/deployment transactions, replacement flows, custom chains,
WalletConnect, Safe owner approval/execution and all existing signer regressions.
Simulator coverage does not substitute for physical device behavior.

### Simulator version and results

Upstream `gridplus-user-env` at `f8bc9e4` passed pairing, personal signing and
a native transfer. Its EIP-712 response failed after approval. The successful
typed-data and batching runs used a local simulator that preserves the ETH_MSG
protocol on approval and reports firmware 0.18.9. Those runs covered reconnect,
Permit2, Safe and nested-array signatures. On Anvil, the test delegate executed
native and token calls with verified balance changes, followed by revocation.
Wallet cancellation, device rejection and a stale nonce each prevented submission.
These checks used a local relay. Hosted relay and physical display QA remain open.

## EIP-7702 and batching

`chrome/eoaExecution/` supplies a narrow local-key/GridPlus signer adapter and
shared atomic authorization preparation. Existing batch and cross-dapp owners
retain encoding, gas selections, request claims, origin/WalletConnect checks,
reset leases, history, receipts and result routing. Explicit delegation keeps
its existing Set/Revoke confirmation and custom-delegate master gate.

The SDK receives encoding 6 for `0x05 || rlp(chainId, delegate, nonce)` and 7
for the exact type-4 envelope. Authorizations are chain-specific, recovered
against the selected account, and never released through a provider method.
Self-submitted authorization nonce is outer nonce + 1. Only the selected
account's single expected authorization is accepted. Both approvals pin one
wallet-session epoch; device/card/path/pairing checks run for each operation.
Old/unknown firmware, altered tuples, wrong signatures, oversized payloads,
stale transaction nonces and changed installed delegation block submission.
There is no fallback to personal-sign, EIP-712 or digest-only authorization.

The first setup review shows the 7702 delegate and a separate option to disable
EIP-7702 and reject the batch. This preference applies to the GridPlus account
across chains. A fresh `wallet_getCapabilities` omits batching and
`wallet_sendCalls` is rejected before queuing. Normal signing and explicit
revocation remain available.

A first setup/repair batch requires authorization approval followed by outer
transaction approval. An already-delegated batch requires only the transaction
approval.
The outer ERC-7821 self-call has zero value; individual inner calls
retain their values. Cross-dapp staging cannot be edited during signing, and
the final source gate rejects a changed stored batch.

Protocol/transport tests: `tests/gridplus/authorization.test.ts` and
`tests/eoaExecution/`. Disposable onchain acceptance (requires `anvil` and `forge` on PATH):

```sh
pnpm --filter @walletchan/extension exec tsx scripts/gridplus-7702-runtime-qa.ts
```

That script starts and stops its own loopback chain, supplies a synthetic device
signature to the actual GridPlus signer, verifies Set/Revoke code and receipts,
and verifies the exact batched self-call bytes and zero outer value. Its test
delegate executes native transfers, mint, transfer and approval in order.
A failing final call must roll back earlier effects. No real wallet, relay or funds are used.
Physical Lattice1/SafeCard approval, rejection, cancellation and display
acceptance remain required before release. Disabling EIP-7702 does not
revoke onchain delegation; revoke explicitly in a Chromium build (or
another compatible wallet) before withdrawing that recovery route.
