# Gas Tank tests

baseRecovery.test.ts covers missing Pimlico receipts after restart without replay.
baseExecutionFixture.ts drives the Base batch with synthetic RPC and device responses.
baseExecution.test.ts uses an imported key. hardwareExecution.test.ts checks
device rejection, pre-signing, session-only recovery, expiry, changed fields
and one broadcast after disconnect.

fundingExecution.test.ts switches tanks, checks old history and rejects stale
funding quotes. vault.test.ts covers concurrent first use and backup reminders.
multiTankRegression.test.ts covers import and deletion without Home, stable names,
previously used indexes, signer removal and reservation expiry.
permissions.test.ts checks concurrent edits, aliases, moves and revocation.
refillExecution.test.ts checks consent before Relay dispatch, retry, stale
responses, quote reuse and settlement after permission removal.
registry.test.ts covers same-seed allocation, isolation and recovery. preferences.ts
exercises the worker preference action from execution fixtures.
snapshot.test.ts freezes independent recovery and session boundaries.
balance.test.ts intercepts the configured Base RPC and checks network and
calldata. Trusted sender coverage lives in background/accountStateRouter.test.ts.
vault.test.ts exercises real encrypted password and passwordless reads against a synthetic RPC.
recoveryProof.test.ts exercises finalized withdrawal expiry and supersession,
plus restart reconciliation for independent and cross-dapp bundle statuses.
withdrawal.test.ts uses a synthetic encrypted seed, IndexedDB and mocked
RPC and Pimlico responses to check quote binding, Max, signing, duplicate
confirmation and pending recovery records. No live submission is required.

funding.test.ts covers recipient binding, minimum output and optional
simulation. fundingExecution.test.ts signs with a synthetic second account
against a mocked RPC and verifies the calldata, single-use confirmation,
history, pending bridge, actual delivery and refund state.

relay.test.ts checks the captured synthetic Arbitrum response in relayQuote.json
against exact order and signature schemas. refillExecution.test.ts uses a
synthetic seed, mocked source and destination RPCs, simulated Relay interruption
and a real local signature to check recovery, expiry, nonce drift and replay.

Use distinct checksummed fixture addresses with letters and digits. Both
quote fixtures mirror Relay's lowercase summaries and checksummed nested
addresses. Keep calldata, order IDs and authorization nonces intact when
varying address casing.

Cross-chain variants exercise every eligible mainnet and both destination
router deployments. baseQuote.test.ts checks the captured Base swap in
baseQuote.json. baseExecution.test.ts uses mocked Pimlico and RPC responses
to check the batch signature, receipt recovery, fee and original sender.

The refill tests also cover native shortfalls, simultaneous recovery,
locked broadcast, missing and altered approvals, receipt-only restart, stale nonce, expiry, mismatched
refund amounts and verified Base credits.

The same harness signs a single swap, an atomic bridge and a dapp batch.
It checks sender, calldata, authorization gas, Activity and bundle status,
plus expired or changed reviews, split failure and missing WalletConnect routes.
walletKitFixture.mjs replaces only the live SDK client. A live synthetic
route gets the original transaction hash exactly once. Removing the route
during the refill leaves the credit visible without sending the transaction.

The fixture also covers sequential step limits, successful and reverted
prerequisites, and cross-dapp delivery to a bundle and WalletConnect.
A new draft survives both success and source disconnection.

recoveryActions.test.ts checks form restoration, ownership, ambiguous
broadcasts and direct or internal native returns. fundingExecution.test.ts
exercises reported and verified ERC-20 refunds through persisted history.

The Base fixture counts fresh USDC reads before and after Pimlico preparation,
checks that pricing is requested once and verifies that the EntryPoint and tank
debit share a single onchain receipt. The cross-dapp fixture also exercises a
native payment with a delegation change before signing. The retry must use
the original nonce and probe ERC-7821 support once per confirmation.

The bridge case in refillExecution.test.ts continues without a UI or alarm after
a transient Relay outage and delivery beyond ten seconds. Recovery cases
distinguish nonce, gas fee and RPC changes from an expired approval.

refillExecution.test.ts covers failed queue writes, recovery after stale
balance and nonce reads, and RPC outages after delivery. Retries preserve
the deadline and consume the original signed transaction once.

baseRecovery.test.ts and baseSessionRecovery.test.ts cover lost Base receipts
after restart and in the original session. refillExecution.test.ts also forces
an HTTP failure and a stale nonce immediately before broadcast.
