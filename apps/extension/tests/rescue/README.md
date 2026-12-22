# Recovery tests

claimAmounts.test.ts covers exact incoming deltas, mixed NFT receipts, missing IDs, invalid previews, excluded assets and edits. Run the offline runtime scenario with `--dapp --incoming` or `--batch --incoming` for the forwarding form and fee review without submission. Add `--missing-ids` to check collection-only receipts.

history.test.ts covers owner indexing, compaction, gas attribution, mixed asset labels and receipt matching. ordinaryGuard.test.ts covers payer locks, reservation rollback and replacement requests. The offline runtime scenario checks confirmed history and verifies that account metadata contains no transaction copy. With `--public` it checks two distinct Activity entries and checks same-tab navigation from the compromised banner and opens details on the source account. Add `--partial` to check that a pre-dispatch failure produces no row.

snapshotReads.test.ts verifies bounded batches, reordered results, request ID validation, rate limits and endpoint-scoped fallback. networkProof.test.ts measures actual snapshot HTTP requests against local Anvil with one and ten ERC-20s on each supported test fixture. Public review adds a priority fee request and, for a funded payer, one unsigned batch measurement. Confirmation records recipient balances.

errors.test.ts covers native gas symbols, RPC error classification and untrusted error text. networkProof.test.ts checks that missing contracts and failed token reads preserve a verified payer shortfall on local chains.

guidedGas.test.ts checks buffered estimates, fallback ceilings, presets, custom gas limits and balance checks. Run the offline profile with `--public --review-rpc --review-gas` to check the custom Base envelope and Fast Ethereum envelope together. The default profile verifies that editing gas invalidates the old review ID without extending expiry.

inventory.test.ts checks chain-aware selection, shared custom token storage, dust and hidden holdings.

relay.test.ts checks that an Ethereum or BNB Chain RPC cannot simulate or submit without a current opt-in. Run the offline public scenario with `--public --custom-rpc` to verify selection, cancellation and submission through a saved endpoint. The regular `--public` run also checks switching back to Flashbots. Add `--bsc` to either command to exercise the same settings with 48 Club and the BSC fixtures.

Run the default policy and mocked relay suite with `pnpm exec tsx --test tests/rescue/*.test.ts` from the extension.

The opt-in test needs Anvil and solc 0.8.30 (set SOLC to the compiler path). Set WALLETCHAN_RESCUE_RUNTIME to a local directory containing the Ethereum mainnet runtime hex for each key in src/chrome/rescue/contracts.ts, named exactly as that key. Retrieve each with read-only eth_getCode. The test checks every hash before loading local code. It signs disposable keys only against local Anvil with chain ID 1. No fork, wallet key or relay is needed.

`proof.test.ts` exercises the single redemption of `execute(batch)`, including a payer
changing the inner recipient without changing the signed grant, mixed assets,
mixed token and NFT minting with same-transaction forwarding, expiry, replay, and a lost authorization nonce race.

From the repository root run `pnpm ui:review rescue --matrix` for the
offline full-tab journey through review, retry, Back, unsupported requests and receipt rechecks. The synthetic
fixture needs no server or runtime files. Inspect the printed PNGs.
The checks below exercise the built extension separately.

After a full extension build, set the same runtime directory and run
`pnpm exec tsx scripts/rescue-runtime-qa.ts` from the extension. This runs
the built extension in a temporary offline Chromium profile with synthetic
RPC data and both blocked and successful mock relay responses. It checks More, import, the account pill and settings, review invalidation, signed envelope, local receipt and duplicate blocking. It never submits a live transaction.

`scripts/rescue-source-qa.ts` checks both import entry points, source selection,
keyboard navigation and clearing the private key on Back.

Use `--inventory` for shared custom tokens, contract hover and copy tools, RPC balances and cross-network
selection across tabs and filters in `scripts/rescue-inventory-qa.ts`. It also runs
`scripts/rescue-positions-qa.ts` to check cached logos, protocol links, zero-value rewards,
failed refresh recovery and a synthetic withdrawal into the token list.

Use `--fees` for the guided review footer. It checks a delayed quote, an
unfunded payer, refusal to sign an unfunded quote, USD conversion, changing
the payer twice and refreshing an expired review without leaving the screen.

Use `--public` with the Base fixtures below for `scripts/rescue-public-qa.ts`. It checks a low payer balance on two chains, covers shared and distinct RPC failures, then checks that successful networks disappear from the alert and stay out of subsequent retries.
Add `--remove-network` to check error tooltips, removing failed and final transactions, and submitting only the remaining network with its selected gas price.
Add `--review-rpc` to change the Base endpoint from review and verify that only the Base fee refreshes. With `--public --custom-rpc --review-rpc`, the test switches to the private relay and back from review. Add `--bsc` for 48 Club.
It selects ETH on Base and Ethereum, opens RPC settings and checks that the
selection survives. A simulated Base rate limit checks that Refresh leaves the
fresh Ethereum quote alone. It checks the public warning, payer identity, simulation
without the payer signature and tracking of the local hash after a bad reply.
Add `--switch-payer` to change payers in the footer and check the saved
account after reload. Combine with `--no-default` to opt out at confirmation.
A single confirmation covers both networks. Back preserves selections without submitting. The mocked
Flashbots relay and Base RPC each receive one submission and the results
show separate transaction hashes. Add `--partial` to change the Ethereum
recipient code after review and verify that only Base is submitted.

Add `--delegated` to exercise delegated payer and recipient accounts and
reject a change of delegate after review. The bridge fixture also exercises
a delegated destination on the receiving network.

Use `--recipient` to check the guided wallet picker, contact search, keyboard
selection, Escape and Back. Simulated ENS responses exercise the real
resolver, including different Ethereum and Base records for the same name.

Use `--contract-recipient` for the guided contract warning, single-button
confirmation after Back and worker rejection of missing consent in
`scripts/rescue-recipient-qa.ts` and the runtime script. Combine it with
`--bridge` to test a contract only on the receiving network and a code
change before signing. The local EVM proof also checks mixed-asset
delivery to a contract and rollback when NFT receiver hooks are absent.

Run the same command with `--seed-payer` for a seed-derived payer. Both
variants use the disposable imported key as the source and check that an
included receipt alone does not produce an "Assets received" message.

Run `--nfts` for offline automatic discovery, loading, spam and network filters, pagination, contract and token ID copy, manual addition and review. Use `--nfts --empty` or `--nfts --retry` for empty or failed lookups in `scripts/rescue-nft-qa.ts`.

`nftIndex.test.ts` covers multichain WalletChan holdings, partial results,
cancellation, precise IDs, cached artwork, untrusted fields,
duplicate suggestions, cursor validation and page bounds.

`relay.test.ts` and `relayFixture.ts` check public and private route selection, simulation
drift, typed envelopes, asynchronous authorization, block limits, Flashbots privacy hints
and BNB bundle handling with inert signature fields and mocked fetch only.

For `networkProof.test.ts` set `WALLETCHAN_RESCUE_NETWORKS` to a directory
containing read-only `eth_getCode` hex responses for the deployment keys in
`src/chrome/rescue/contracts.ts`. Name each file `<network>-<key>` using
`ethereum` (1), `bsc` (56), `base` (8453), `monad` (143) and `ethereum-sepolia` (11155111). Run
`pnpm exec tsx --test tests/rescue/networkProof.test.ts` with Anvil available.
It verifies runtime hashes, network gates, expected balance checks, hostile
delegation replacement, public submission, sponsored permission revocation, fees and receipt tracking. Keys are freshly generated
for local tests. Each chain uses an isolated loopback EVM with an explicit
outbound fetch guard. This does not exercise a live builder or BNB consensus.

`forwardingHistory.test.ts` covers sponsored history compaction, receipt matching,
status labels, native fee attribution and original request recovery. In the
offline provider harness, run `--dapp --incoming --forward-activity` for a single
token and `--batch --seed-payer --incoming --forward-activity` for a mixed batch.
Both check a single confirmed row and open Transaction details at 360px.
Set `WALLETCHAN_RESCUE_SCREENSHOT` to a local filename prefix for both captures.

`sponsoredRevoke.test.ts` checks pinned permission revocation, grant changes,
tampering and receipt mirroring.

`ordinaryGuard.test.ts` checks that changing the flag preserves authorized
message signatures while blocking ordinary transactions and prepared retries. It queues an ordinary send behind a mock private simulation and checks that the payer's lock expires and only affects the selected chain. It signs disposable, offline transaction bytes only.

Use `--send` to initiate a normal wallet transfer or `--multi` for a grouped
Send review. Both check the private payer envelope, completed request and
receipt path against the same offline relay.

Pass `--swap` or `--bridge` for a synthetic firm quote, pinned recipient,
signed envelope, and distinct same-chain receipt vs cross-chain status.
The quote and destination RPC are intercepted by `scripts/rescue-route-qa.ts`.

For injected EIP-1193 requests pass `--dapp` or `--batch` to the runtime
script. The helper `scripts/rescue-provider-qa.ts` uses a synthetic site,
a real provider approval, an appended claim transfer and a mocked relay.
It edits gas in the request footer. Add `--review-rpc` to switch to a
custom RPC and back, or `--contract-recipient` to verify that fee edits
clear contract consent.
Keep a draft open in Rescue and a second wallet tab on Home. Check that
signatures and transactions reach the regular tab and popup, that the draft
survives, and that a fresh Rescue tab ignores queued requests.
Before either transaction, `scripts/rescue-signature-qa.ts` verifies SIWE
and typed-data signatures against the marked account and checks that
no relay submission occurred. The extension context stays offline throughout.
