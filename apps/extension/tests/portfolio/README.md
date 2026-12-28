# Portfolio tests

This directory freezes the portfolio display-state boundary:

- `bundleAccess.test.ts` checks account eligibility, Safe owners, partial failures and individual stake thresholds.
- `bundleRefresh.test.ts` checks refresh order and running subtotals across cached holdings, failures and retries.
- `bundles.test.ts` covers membership, history, cached balances, refresh pacing,
  cancellation, network filters, position search and token distribution.
- `architecture.test.ts` enforces the single source folder, 400-line ceiling,
  pure-policy/effect separation, direct background composition, and snapshot
  refresh ordering.
- `pickerHoldings.test.ts` covers fresh Home prices on receipt rows, account
  and network isolation, hidden tokens and balance updates.
- `heatmap.test.ts` and `snapshotStorage.test.ts` cover UTC day and year boundaries, gaps, daily compaction and the recent chart window.
- State, cache, chart, and token-key tests cover public display behavior.
- The browser navigation test remains explicit runtime QA and is excluded from
  the recursive security runner by basename.

`debtAccounting.test.ts` covers Zerion-to-server-to-extension debt direction, signed chain totals, legacy supply compatibility, malformed/oversized collections, negative cache round-trips and idempotent V3 invalidation. WCHAN and snapshot tests retain debt signs. Website `portfolioDebt.test.ts` covers loan/borrow classification, positive/negative provider magnitudes, rewards, chain separation, bounds and Octav debt-only positions.
