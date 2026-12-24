import type { DefiPosition, PortfolioResponse, PortfolioToken } from "@/chrome/portfolio/api";
import { getPortfolioTokenKey } from "@/chrome/portfolio/hiddenTokens";
import { isNativePortfolioToken } from "@/components/tokenHoldingsUtils";
import {
  buildAssetDisplayRows,
  filterPortfolioTokens,
  getChainTotals,
  getPortfolioTokenBalance,
  hasRenderablePortfolioToken,
} from "../Holdings/transforms";

type Contribution = { address: string; amount: number; valueUsd: number };
export const tokenKey = (token: PortfolioToken) =>
  getPortfolioTokenKey(token.chainId, isNativePortfolioToken(token) ? "native" : token.contractAddress);

export function aggregateBundle(data: ReadonlyMap<string, PortfolioResponse>) {
  const positions: { address: string; position: DefiPosition }[] = [];
  const contributions = new Map<string, Contribution[]>();
  const tokens = new Map<string, PortfolioToken>();
  const omittedByAddress = new Map<string, number>();
  const omittedByChain: Record<number, number> = {};
  let omitted = 0;
  for (const [address, portfolio] of data) {
    const excluded = portfolio.omittedTokenValueUsd ?? 0;
    if (excluded > 0) omittedByAddress.set(address, excluded);
    omitted += excluded;
    for (const [chain, value] of Object.entries(portfolio.omittedTokenValueUsdByChain ?? {})) {
      const id = Number(chain);
      if (value > 0) omittedByChain[id] = (omittedByChain[id] ?? 0) + value;
    }
    for (const position of portfolio.defiPositions) positions.push({ address, position });
    for (const token of portfolio.tokens) {
      if (!hasRenderablePortfolioToken(token)) continue;
      const key = tokenKey(token);
      const amount = getPortfolioTokenBalance(token);
      const total = tokens.get(key);
      if (!total) {
        tokens.set(key, { ...token });
        contributions.set(key, []);
      } else {
        total.valueUsd += token.valueUsd;
        total.balance = String(getPortfolioTokenBalance(total) + amount);
        total.logoUrl ||= token.logoUrl;
      }
      const owners = contributions.get(key)!;
      const last = owners.at(-1);
      if (last?.address === address) {
        last.amount += amount;
        last.valueUsd += token.valueUsd;
      } else owners.push({ address, amount, valueUsd: token.valueUsd });
    }
  }
  for (const owners of contributions.values()) owners.sort((a, b) => b.amount - a.amount);
  positions.sort((a, b) => b.position.valueUsd - a.position.valueUsd);
  const mergedTokens = [...tokens.values()];
  const rows = bundleRows(mergedTokens, null);
  const chainTotals = getChainTotals(
    mergedTokens,
    positions.map(({ position }) => position),
    omittedByChain,
  );
  const tokenTotal = rows.reduce((sum, row) => sum + row.valueUsd, omitted);
  const positionTotal = positions.reduce((sum, row) => sum + row.position.valueUsd, 0);
  return {
    mergedTokens,
    chainTotals,
    omittedByChain,
    contributions,
    omittedByAddress,
    rows,
    positions,
    tokenTotal,
    positionTotal,
    omitted,
    total: tokenTotal + positionTotal,
  };
}

function bundleRows(tokens: PortfolioToken[], chainId: number | null) {
  const { primaryAssetRows, lowValueAssetRows } = buildAssetDisplayRows(tokens, chainId);
  const rows = primaryAssetRows.concat(lowValueAssetRows);
  for (const row of rows) {
    if (row.kind === "aggregate") row.tokens.sort((a, b) => b.valueUsd - a.valueUsd);
  }
  return rows;
}

function matchesPosition(position: DefiPosition, query: string) {
  const matches = (value: string) => value?.toLocaleLowerCase().includes(query);
  return (
    matches(position.protocol) ||
    matches(position.name.replace(/[_-]+/g, " ")) ||
    matches(position.type.replace(/[_-]+/g, " ")) ||
    [position.assets, position.borrowAssets, position.rewardAssets].some((assets) =>
      assets?.some((asset) => matches(asset.symbol) || matches(asset.name)),
    )
  );
}

type BundleModel = ReturnType<typeof aggregateBundle>;

export function filterBundleTokens(model: BundleModel, chainId: number | null, search: string | null) {
  const query = search?.trim() ?? "";
  if (chainId === null && !query) return model;
  const rows = bundleRows(filterPortfolioTokens(model.mergedTokens, chainId, query), chainId);
  const omitted = query ? 0 : chainId === null ? model.omitted : model.omittedByChain[chainId] ?? 0;
  return { rows, omitted, tokenTotal: rows.reduce((sum, row) => sum + row.valueUsd, omitted) };
}

export function filterBundlePositions(model: BundleModel, chainId: number | null, search: string | null) {
  const query = search?.trim().toLocaleLowerCase();
  if (chainId === null && !query) return model;
  const positions = model.positions.filter(
    ({ position }) =>
      (chainId === null || position.chainId === chainId) && (!query || matchesPosition(position, query)),
  );
  return { positions, positionTotal: positions.reduce((sum, row) => sum + row.position.valueUsd, 0) };
}
