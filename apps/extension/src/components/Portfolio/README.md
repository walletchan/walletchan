# Portfolio UI domain

Portfolio screens and controllers live here instead of accumulating in the
shared `components/` root. The historical
`components/TokenHoldings.tsx` import is a policy-free compatibility facade for
`Holdings/TokenHoldings.tsx` and its public prop/state types.

- `PortfolioFilters.tsx` shares the network picker and search controls between Home and Portfolio Bundle.
- `Heatmap/` owns the public account calendar, UTC balance changes and month/year navigation.
- `Bundle/` owns the full-tab address editor, Legend access check, paced refresh, aggregate model and expandable balances. `Bundle/demo.ts` supplies the offline sample for the shared overview.
- `Holdings/` owns the assets/DeFi holdings controller, cache adapter, derived
  display model, rows, and list presentation.
- `PortfolioOptionsSheet.tsx` owns the compact portfolio action and preference
  surface; `useUnifyPortfolioBalances.ts` and `useFollowDappNetwork.ts` own its
  synced display preferences through `usePortfolioPreference.ts`.
- `portfolioPreferences.ts` defines the preference key and fail-safe default.
- `PortfolioBalanceChart.tsx` isolates chart-hover and animated-balance state
  from the holdings and Activity subtrees. `AnimatedPortfolioValue.tsx` formats and animates the main balance and bundle refresh subtotal.
- `usePortfolioChartSnapshots.ts` keeps a same-address chart mounted while
  snapshot storage refreshes in the background.
- `performanceDebug.ts` and `usePortfolioChartHoverMetrics.ts` provide opt-in
  renderer timings without routine production-console noise.
- Root-level historical component paths remain compatibility facades only.

Keep data loading and effects in hooks, deterministic transforms in plain
modules, and Chakra presentation in focused components. A feature file should
stay below roughly 400 lines; split at a state/effect or presentation boundary
before it reaches that size.

Pure filtering, enrichment, aggregation, and totals are covered by
`tests/ui/portfolioHoldingsModel.test.ts`. Portfolio cache, privacy, navigation,
and balance behavior remain covered under `tests/portfolio/`; rendered states
belong in preview/runtime QA.

For a local performance trace, run
`localStorage.setItem("walletchan:debug:portfolio-performance", "1")` in the
extension view's DevTools console and reload. Logs use the
`[WalletChan portfolio perf]` prefix and include React commits, tab-paint
latency, chart-hover event gaps, token-transform timings, and RPC batch sizes.
Remove the key and reload to disable them.
