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

Follow one persisted record from submission to row to receipt and reopen.
Compare a single swap with several inputs and a bridge with several orders.
Use the intended action and asset marks in both places. Router method names,
counts and missing dapp metadata must not displace a known result.

Check partial settlement, pending updates and long symbols. For holdings
compare grouped, expanded and individual rows. Distinguish holding value
from unit price. Verify units, alignment and hover or keyboard affordances
with both sparse and crowded data.
