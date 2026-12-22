import type { PortfolioToken } from "@/chrome/portfolio/api";
import { getPortfolioTokenKey } from "@/chrome/portfolio/hiddenTokens";
import { loadPortfolioTokenCatalog } from "@/chrome/portfolio/tokenCatalog";
import { fillMissingHoldingPrices, selectPortfolioTokensForInteraction } from "@/chrome/portfolio/consumerPolicy";
import { holdingsCacheKey, readCachedHoldingsSnapshot } from "./cache";

/** Send and Swap can still see a cached pre-receipt API response after Home refreshed. */
export async function loadPickerHoldings(
  address: string,
  chainReloadKey: string,
  initialToken?: PortfolioToken | null,
): Promise<PortfolioToken[]> {
  const catalog = await loadPortfolioTokenCatalog(address, { enrich: false });
  const priorityKeys = new Set([...catalog.customTokenKeys, ...catalog.recentReceivedTokenKeys]);
  if (initialToken) {
    priorityKeys.add(getPortfolioTokenKey(initialToken.chainId, initialToken.contractAddress));
  }
  const snapshot = readCachedHoldingsSnapshot(holdingsCacheKey(address, chainReloadKey));
  const tokens = fillMissingHoldingPrices(catalog.tokens, snapshot);
  return selectPortfolioTokensForInteraction(tokens, priorityKeys);
}
