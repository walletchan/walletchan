import type { PortfolioToken } from "./api";

export const INTERACTIVE_PORTFOLIO_TOKEN_LIMIT = 200;
export const MANAGE_PORTFOLIO_TOKEN_LIMIT = 300;
export const TOKEN_PICKER_PAGE_SIZE = 60;

function tokenKey(token: PortfolioToken): string {
  return `${token.chainId}-${token.contractAddress.toLowerCase()}`;
}

function isNative(token: PortfolioToken): boolean {
  const address = token.contractAddress.toLowerCase();
  return address === "native" || address === "0x0000000000000000000000000000000000000000";
}

/**
 * Keeps interactive views proportional to what they can use. Native assets,
 * user-added assets, recent receipts, and an already-selected asset win before
 * the catalog's highest-value ordering fills the remaining slots.
 */
export function selectPortfolioTokensForInteraction(
  tokens: readonly PortfolioToken[],
  priorityKeys: ReadonlySet<string> = new Set(),
  limit = INTERACTIVE_PORTFOLIO_TOKEN_LIMIT,
): PortfolioToken[] {
  const boundedLimit = Math.max(0, Math.floor(limit));
  if (boundedLimit === 0 || tokens.length === 0) return [];

  const unique = new Map<string, PortfolioToken>();
  for (const token of tokens) {
    const key = tokenKey(token);
    if (!unique.has(key)) unique.set(key, token);
  }

  const ranked = Array.from(unique.values()).sort((a, b) => {
    const aPriority = priorityKeys.has(tokenKey(a)) || isNative(a);
    const bPriority = priorityKeys.has(tokenKey(b)) || isNative(b);
    if (aPriority !== bPriority) return aPriority ? -1 : 1;
    if (b.valueUsd !== a.valueUsd) return b.valueUsd - a.valueUsd;
    const balanceDifference = (Number(b.balance) || 0) - (Number(a.balance) || 0);
    if (balanceDifference !== 0) return balanceDifference;
    return a.symbol.localeCompare(b.symbol);
  });

  return ranked.slice(0, boundedLimit);
}

/** Carry only recent unit prices into current rows. RPC still owns every balance. */
export function fillMissingHoldingPrices(
  tokens: PortfolioToken[],
  snapshot: { tokens: readonly PortfolioToken[]; timestamp: number } | null,
  now = Date.now(),
): PortfolioToken[] {
  if (!snapshot) return tokens;
  const age = now - snapshot.timestamp;
  if (!(age >= 0 && age < 60_000)) return tokens;
  const prices = new Map<string, number>();
  for (const token of snapshot.tokens) {
    if (Number.isFinite(token.priceUsd) && token.priceUsd > 0) {
      prices.set(tokenKey(token), token.priceUsd);
    }
  }
  return tokens.map((token) => {
    if (token.priceUsd > 0) return token;
    const priceUsd = prices.get(tokenKey(token));
    if (!priceUsd) return token;
    const valueUsd = Number(token.balance) * priceUsd;
    return { ...token, priceUsd, valueUsd: Number.isFinite(valueUsd) && valueUsd > 0 ? valueUsd : 0 };
  });
}
