import { useMemo } from "react";
import { HoldingsTable } from "../Portfolio/Holdings/HoldingsList";
import { useProgressiveHoldingsRows } from "../Portfolio/Holdings/useProgressiveHoldingsRows";
import { useVisibleHoldingLogos } from "../Portfolio/Holdings/useVisibleHoldingLogos";
import { formatUsd } from "@/lib/currencyFormatUtils";
import type { Inventories } from "./inventoryScan";
import { groups } from "./useInventoryBalances";

const noAssets: never[] = [];

export function DefiPositions({ inventories, filter, onShowAllNetworks }: {
  inventories: Inventories;
  filter: number | null;
  onShowAllNetworks: () => void;
}) {
  // Grouping by chain for rescue splits the portfolio's value-ranked list.
  const positions = useMemo(() => groups(inventories)
    .filter(({ chainId }) => filter === null || chainId === filter)
    .flatMap((group) => group.positions)
    .sort((a, b) => b.valueUsd - a.valueUsd), [inventories, filter]);
  const page = useProgressiveHoldingsRows({
    primaryRows: noAssets,
    lowValueRows: noAssets,
    positions,
    includeLowValueRows: false,
    resetKey: String(filter),
  });
  const resolveLogo = useVisibleHoldingLogos(noAssets, page.visiblePositions);

  return (
    <HoldingsTable
      view="positions"
      filteredDefiPositions={page.visiblePositions}
      defiPositionCount={positions.length}
      loading={false}
      tokenCount={0}
      searchQuery=""
      hasNetworkFilter={filter !== null}
      onShowAllNetworks={onShowAllNetworks}
      hasMore={page.hasMore}
      remainingCount={page.remainingCount}
      onLoadMore={page.loadNextPage}
      resolveLogo={resolveLogo}
      hideValue={false}
      formatUsd={formatUsd}
    />
  );
}
