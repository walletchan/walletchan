import { RETIRED_CHAIN_IDS } from "@/lib/retiredChains";
import type { NetworksInfo } from "@/types";
import type { DecodedPortfolioResponse, PortfolioToken } from "./api";

/** Remote holdings can include networks outside the wallet registry. */
export function filterRetiredHoldings(
  tokens: PortfolioToken[],
  data: Pick<
    DecodedPortfolioResponse,
    "defiPositions" | "omittedTokenValueUsd" | "omittedTokenValueUsdByChain"
  >,
  networksInfo: NetworksInfo,
) {
  const retired = new Set(RETIRED_CHAIN_IDS);
  for (const entry of Object.values(networksInfo)) {
    if (entry.isCustom) retired.delete(entry.chainId);
  }
  const keep = (row: { chainId: number }) => !retired.has(row.chainId);
  const omittedTokenValueUsdByChain = { ...data.omittedTokenValueUsdByChain };
  let omittedTokenValueUsd = data.omittedTokenValueUsd;
  for (const chainId of retired) {
    omittedTokenValueUsd -= omittedTokenValueUsdByChain[chainId] ?? 0;
    delete omittedTokenValueUsdByChain[chainId];
  }
  return {
    tokens: tokens.filter(keep),
    defiPositions: data.defiPositions.filter(keep),
    omittedTokenValueUsd: Math.max(0, omittedTokenValueUsd),
    omittedTokenValueUsdByChain,
  };
}
