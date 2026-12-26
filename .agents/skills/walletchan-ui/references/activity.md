# Holdings, history and transaction details

[Home](../../../../_docs/design/references/home.png) and [PortfolioTabs](../../../../apps/extension/src/components/PortfolioTabs.tsx)
show balances. [History](../../../../_docs/design/references/history.png) and [ActivityItem](../../../../apps/extension/src/components/Activity/ActivityItem.tsx)
show rows. Match [swap](../../../../_docs/design/references/swap-receipt.png) or
[bridge receipt](../../../../_docs/design/references/bridge-receipt.png) in Details.

- Keep scope, tab and position on return. Lead with action, identity and
  status. Reserve space at right for signed amount and short time.
- Use [ActivityStatus](../../../../apps/extension/src/components/Activity/ActivityStatus.tsx) and the domain model.
  Distinguish submission, source confirmation, destination delivery, failure
  and refunds. Avoid implying settlement from a successful source transaction.
- In [TxDetailScreen](../../../../apps/extension/src/components/TransactionDetails/TxDetailScreen.tsx), lead with the
  result. Use [BridgeSummary](../../../../apps/extension/src/components/TransactionDetails/BridgeSummary.tsx) for
  cross-chain legs. Keep explorer controls bound to the correct transaction
  and network. Technical metadata follows the asset changes.

## Gas Tank

Show pending top-ups in the tank. Credit only on delivery. Close after
Confirm and reopen mid-refill. Track one Activity row through broadcast.
Expand the refill beside gas fees for Relay cost and its own explorer links.
If the request expires after delivery, show refill success and transaction expiry.
Hide gas estimates for unsent transactions. Reopen the dapp or review a fresh wallet swap
quote without repeating the refill.

## Batch and sponsored history

Check that the writer and both readers reconcile one record per submitted tx under
the right account even with another payer. Reopen cold after partial submission.

Reuse [SendTokenStack](../../../../apps/extension/src/components/Activity/SendTokenStack.tsx) in Activity and Details. Overlap up to three
logos, keeping the network badge clear. Lead with the action and list
symbols underneath. Avoid raw method lists. Show forwarding in the same
entry. Check mixed tokens and NFTs, recipient and actual fee attribution.
Compare single and multi-input swaps and bridges with several orders.

In `Rescue/Result` align chain left and status with icon right. Center a
pending relay deadline between them, moving it below on narrow screens.
Keep the hash, copy and explorer together underneath.

## Portfolio chart

Use `pnpm ui:review portfolio --capture` for Home. Check the same change
for individual accounts and bundles in [PortfolioBalanceChart](../../../../apps/extension/src/components/Portfolio/PortfolioBalanceChart.tsx).
Try zero, one and two snapshots, a flat balance and uneven timestamps with
a recording gap. Switch accounts while history loads and check that a late
reply cannot display the previous balance.

Keep the line, fill and hover marker on the same [chart geometry](../../../../apps/extension/src/components/portfolioChartPath.ts).
Use raw snapshot values for the tooltip and percentage change. Check both
endpoints and verify smoothing never blends balances across a long gap.

## Holdings and positions

Check expanded and single rows for value vs unit price, long symbols,
aligned units and keyboard access.

For positions reuse Home’s [HoldingsTable](../../../../apps/extension/src/components/Portfolio/Holdings/HoldingsList.tsx)
with its logo cache and paging. Keep chain-badged app mark, dapp
link, token marks and $0 rewards. In Rescue align the withdrawal
hint opposite the network filter above the list. Refresh after external
changes and failures. Keep valid filters and selections. Check custom asset additions both ways.
