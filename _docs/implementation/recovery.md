# L2 transaction recovery

## Arbitrum delayed-inclusion recovery

The Arbitrum route is enabled for Arbitrum One and Robinhood mainnet (`4663`,
parent Ethereum) / testnet (`46630`, parent Sepolia). Robinhood uses independent
verified contract pins in `FORCE_INCLUSION_CHAINS`; see
`ARBITRUM_FORCE_INCLUSION.md` for addresses and live verification. Single
private-key/seed-phrase and Ledger transactions are supported; Bankr, Safe,
impersonator, and batch exclusions still apply to the Arbitrum route.

The signed `sendL2Message` path validates the Bridge event sender against
Nitro's L1-to-L2 address alias (addition modulo 160 bits), including for EOAs.
`arbitrumForceInclusion/receiptValidation.ts` shares that check between initial
submission and recovery and preserves kind, data-hash, message-index, signed
prefix, and child-hash validation. The stored sender remains the exact emitted
alias required by the force-inclusion preimage.
Successful history entries with L1 gas already accounted for are skipped during
startup; successful entries missing gas only backfill that gas and never reopen
force-message validation or downgrade success. Each failed recovery is isolated
so other entries and bundles continue, with a local warning containing history
ID, transaction hashes, and the failed check. Startup catches scan-level failures.
No transaction bytes, credentials, or new storage keys are logged or introduced.
