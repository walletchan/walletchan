import { chainHasNativeToken } from "@/constants/chainRegistry";
import { getChainEnvironmentLabel } from "@/lib/chainIcons";
import { getResolvedChainById, getResolvedChains } from "@/lib/chains";
import { withNativeLogo } from "./nativeLogo";
import type { NetworksInfo } from "@/types";
import { RETIRED_CHAIN_IDS } from "@/lib/retiredChains";
import type { DecodedPortfolioResponse, PortfolioToken } from "./api";
import { getPortfolioTokenKey } from "./hiddenTokens";
import type { TokenMetadata } from "./catalogTypes";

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

export function isTestnetChain(
  chainId: number,
  networksInfo: NetworksInfo,
): boolean {
  const chainName = getResolvedChainById(chainId, networksInfo)?.name;
  return getChainEnvironmentLabel(chainId, chainName) === "TESTNET";
}

export function isNativeToken(token: PortfolioToken): boolean {
  return (
    token.contractAddress === "native" ||
    token.contractAddress === "0x0000000000000000000000000000000000000000"
  );
}

export function applyTokenMetadata(
  token: PortfolioToken,
  metadata: TokenMetadata | undefined,
): PortfolioToken {
  if (!metadata) return token;
  const logoUrl = token.logoUrl || metadata.logoUrl;
  const symbol = token.symbol || metadata.symbol || token.symbol;
  const name = token.name || metadata.name || metadata.symbol || token.name;
  const decimals = token.decimals ?? metadata.decimals ?? 18;
  if (
    logoUrl === token.logoUrl &&
    symbol === token.symbol &&
    name === token.name &&
    decimals === token.decimals
  ) {
    return token;
  }
  return { ...token, logoUrl, symbol, name, decimals };
}

export function finalizePortfolioTokens(
  tokens: PortfolioToken[],
  hiddenTokenKeys: Set<string>,
  networksInfo: NetworksInfo,
): { visibleTokens: PortfolioToken[]; allTokenKeys: Set<string> } {
  const chains = new Map(getResolvedChains(networksInfo).map((c) => [c.chainId, c]));
  const finalTokens = tokens
    .filter((token) => !isNativeToken(token) || chainHasNativeToken(token.chainId))
    .map((token) => {
      if (!isNativeToken(token)) return token;
      const chain = chains.get(token.chainId);
      const next = withNativeLogo(token, chain);
      return getChainEnvironmentLabel(token.chainId, chain?.name) === "TESTNET"
        ? { ...next, priceUsd: 0, valueUsd: 0 }
        : next;
    });
  const visibleTokens = finalTokens.filter(
    (token) =>
      !hiddenTokenKeys.has(
        getPortfolioTokenKey(token.chainId, token.contractAddress),
      ),
  );
  return {
    visibleTokens,
    allTokenKeys: new Set(
      finalTokens.map((token) =>
        getPortfolioTokenKey(token.chainId, token.contractAddress),
      ),
    ),
  };
}

/** Fill missing ERC-20 prices without replacing native or already priced assets. */
export function applyErc20Prices(tokens: PortfolioToken[], prices: Map<string, number>): PortfolioToken[] {
  return tokens.map((token) => {
    if (isNativeToken(token) || token.priceUsd > 0) return token;
    const price = prices.get(`${token.chainId}-${token.contractAddress.toLowerCase()}`);
    if (!price || price <= 0) return token;
    const balance = parseFloat(token.balance || "0");
    return { ...token, priceUsd: price, valueUsd: balance > 0 ? balance * price : 0 };
  });
}
