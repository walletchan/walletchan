# WCHAN staking reads audit map

`contractReads.ts` is the only staking RPC boundary. It validates the trusted
UI's owner and bounded decimal preview amount, resolves the extension's
configured Base RPC through the existing hardened transport, and performs only
the fixed vault/token read calls declared in `abi.ts`. Bundle reads batch eligible Base vault share balances. `bundleRanks.ts`
loads wallet records and verifies current Safe authority. `bundleAccess.ts`
applies the account policy and shared Legend threshold. Single-owner rank and preview requests
each read one contract method. Full snapshots batch six reads and an optional
preview through Multicall3. These methods are independent of the caller address.
Forks without Multicall3 can use direct reads. Transport errors and rate limits
do not trigger a retry of each method.

`vaultMetrics.ts` is the fixed WalletChan API boundary for the website's
canonical 7-day WCHAN, WETH, and total APY projection. It enforces the shared
redirect/credential/deadline/response-size policy and a bounded numeric schema.

The stable `chrome/staking.ts` facade re-exports this domain. It has no policy,
storage, or network implementation. `background/tokenDataRouter.ts` owns the
trusted-wallet-UI transport. Staking writes never pass through this read
domain; reviewed, account-pinned writes use the reset-aware internal execution
routes documented by `components/Staking/README.md`.
