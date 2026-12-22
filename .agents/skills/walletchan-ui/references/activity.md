# Holdings, history and transaction details

Start at [Home](../../../../_docs/design/references/home.png) and [PortfolioTabs](../../../../apps/extension/src/components/PortfolioTabs.tsx)
for balances. Use [history](../../../../_docs/design/references/history.png) and [ActivityItem](../../../../apps/extension/src/components/Activity/ActivityItem.tsx)
for a list. Match [the swap receipt](../../../../_docs/design/references/swap-receipt.png) or
[bridge receipt](../../../../_docs/design/references/bridge-receipt.png) for detail.

- Preserve the scope, tabs and position when opening a row. Keep the action,
  identity and status readable together. Reserve right-hand space for the
  amount, its sign and a short time. Prioritize meaningful values over metadata.
- Use [ActivityStatus](../../../../apps/extension/src/components/Activity/ActivityStatus.tsx) and the domain model.
  Distinguish submission, source confirmation, destination delivery, failure
  and refunds. Avoid implying settlement from a successful source transaction.
- In [TxDetailScreen](../../../../apps/extension/src/components/TransactionDetails/TxDetailScreen.tsx), lead with the
  result. Use [BridgeSummary](../../../../apps/extension/src/components/TransactionDetails/BridgeSummary.tsx) for
  cross-chain legs. Keep explorer controls bound to the correct transaction
  and network. Technical metadata follows the asset changes.

## Batch and sponsored history

Check the writer and both readers. One record per submitted transaction
under the intended account, even with another payer. Reconcile pending
and observed results. Reopen cold after partial submission.

Reuse [SendTokenStack](../../../../apps/extension/src/components/Activity/SendTokenStack.tsx) in Activity and Details. Overlap up to three
logos, keeping the network badge clear. Lead with the action and list
symbols underneath. Avoid raw method lists. Show forwarding in the same
entry. Check mixed tokens and NFTs, recipient and actual fee attribution.
Compare single and multi-input swaps and bridges with several orders.

In `Rescue/Result` align chain left and status with icon right. Center a
pending relay deadline between them, moving it below on narrow screens.
Keep the hash, copy and explorer together underneath.

## Holdings and positions

Compare expanded and individual rows. Separate holding value from unit
price. Check long symbols, aligned units and keyboard access.

For positions reuse Home’s [HoldingsTable](../../../../apps/extension/src/components/Portfolio/Holdings/HoldingsList.tsx)
with its logo cache and paging. Keep the app mark with chain badge, dapp
link, underlying token marks and $0 rewards. In Rescue align the withdrawal
hint opposite the network filter above the list. Test refresh
after an external change and on failure. Keep valid filters and selections.
Verify custom assets added from either view appear in the other.
