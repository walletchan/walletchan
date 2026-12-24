# WCHAN staking UI audit map

`StakingScreen.tsx` is the public composition root. It owns tab and amount
selection, composes the balance, condition, amount, and review surfaces, and
contains no RPC or signing implementation. More and Swap both navigate to this
screen. Buy WCHAN uses the same Base ETH → WCHAN shortcut as the wallet menu.

- `FeeTiers.tsx` shares the tier drawer and progress display with Swap. Staking
  reuses its vault state. Swap and More use `hooks/useSwapFeeTier.ts` for a balance-only
  read. `model/feeTier.ts` compares raw Base vault shares at inclusive thresholds.
- `hooks/rankBalance.ts` shares one owner’s display balance and pending request
  within a wallet window for up to 30 seconds. A full vault snapshot replaces
  that balance. Staking submission clears it. Tier drawer toggles do not read.
- `hooks/useStakingState.ts` refreshes the full vault snapshot every five seconds
  while visible outside review. The two tabs use the same snapshot. Edits
  within that interval request just a preview after 250 ms. The account-keyed
  screen keeps transaction inputs local and ignores superseded responses.
- `hooks/useWchanPrice.ts` reuses the wallet's cached token-price route for the
  accessible token/USD amount toggle.
- `hooks/useWchanApy.ts` is the staking screen’s 7-day APY source. It uses
  the trusted wallet-UI transport first, retains the released bounded website
  request as fallback, and preserves zero as a valid resolved APY.
- `hooks/useStakingController.ts` owns reviewed call preparation, batch
  capability resolution, and signer pinning. It calls Swap's `submitPreparedCalls`
  with the staking routes for native gas and the shared quote-bound executor
  for token payment.
- `model/stakingModel.ts` owns pure amount, penalty-window, and calldata plans.
- `model/stakingApy.ts` preserves valid zero APY values while rejecting malformed
  remote projections.
- `model/stakingFormatting.ts` owns pure financial display formatting.
- `StakingBalanceSummary.tsx`, `StakingAmountPanel.tsx`, and
  `StakingConditions.tsx` are focused presentation modules.
- `StakingReviewScreen.tsx` owns final call, gas, batching, and Ledger review
  presentation. The pinned footer uses MultiToken's `GroupGas` for signer,
  payment options, gas editing and fee validity.

Data flows from the screen into the feature hooks and pure models, then into
domain-free UI primitives. Background reads live under `chrome/staking/`.
EOA execution remains account-pinned and reset-aware through the existing internal
multi-transaction handlers. `BunkerStakingReview.tsx` instead embeds the staking
summary in the shared Bunker confirmation: approval/deposit, redeem and claim
use the Bunker rotation and payer coordinator. Preparation is claimed before
awaiting a runtime response, and Bunkers on other chains cannot start Base
staking. Tests cover calldata/amount decisions and every wallet-type execution
plan; hardware acceptance additionally requires real-device QA.
