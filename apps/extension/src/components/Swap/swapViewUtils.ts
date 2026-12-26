import type { PortfolioToken } from "@/chrome/portfolio/api";
import { NATIVE_TOKEN_ADDRESS } from "@/chrome/swapApi";
import { SWAP_SUPPORTED_CHAIN_IDS } from "@/constants/chainRegistry";
import type { PreparedDelegation } from "./swapViewTypes";
import { formatTokenAmountFromBase } from "@/lib/tokenFormatUtils";
import { formatWithCommas } from "@/lib/convertUtils";

// Group the displayed estimate without applying the review's six-significant-digit rounding.
export function formatOutputAmount(amount: string, decimals: number): string {
  return formatWithCommas(formatTokenAmountFromBase(amount, decimals));
}

/** Keep quote summaries readable without hiding exact values behind ellipses. */
export function formatQuoteSummaryAmount(amount: string): string {
  if (amount.length <= 12) return amount;
  const value = Number(amount);
  if (!Number.isFinite(value) || Math.abs(value) < 1_000) return amount;
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumSignificantDigits: 6,
  }).format(value);
}

/** Prefer the first funded pin, then compare USD values within that rank. */
export function pickDefaultSwapSellToken(
  tokens: readonly PortfolioToken[],
  chainId?: number,
  selectableChainIds?: ReadonlySet<number>,
  pinnedIds: readonly number[] = [],
): PortfolioToken | null {
  const funded = tokens.filter(
    (token) =>
      SWAP_SUPPORTED_CHAIN_IDS.has(token.chainId) &&
      (chainId === undefined || token.chainId === chainId) &&
      (!selectableChainIds || selectableChainIds.has(token.chainId)) &&
      (token.valueUsd > 0 || parseFloat(token.balance || "0") > 0),
  );
  if (funded.length === 0) return null;
  const ranks = new Map(pinnedIds.map((id, index) => [id, index]));
  return funded.reduce((best, token) => {
    const rank = ranks.get(token.chainId) ?? pinnedIds.length;
    const bestRank = ranks.get(best.chainId) ?? pinnedIds.length;
    if (rank !== bestRank) return rank < bestRank ? token : best;
    return token.valueUsd > best.valueUsd ? token : best;
  });
}

export function resolveInitialSwapChainId(
  initialChainId: number,
  initialSellToken?: PortfolioToken,
  bunkerChainId?: number,
): number {
  if (bunkerChainId !== undefined) return bunkerChainId;
  if (
    initialSellToken &&
    SWAP_SUPPORTED_CHAIN_IDS.has(initialSellToken.chainId)
  ) {
    return initialSellToken.chainId;
  }
  return SWAP_SUPPORTED_CHAIN_IDS.has(initialChainId) ? initialChainId : 1;
}

export function findNativeTokenForChain(
  tokens: readonly PortfolioToken[],
  chainId: number,
): PortfolioToken | undefined {
  return tokens.find(
    (token) => token.chainId === chainId && token.contractAddress === "native",
  );
}

export function to0xToken(token: PortfolioToken): string {
  return token.contractAddress === "native"
    ? NATIVE_TOKEN_ADDRESS
    : token.contractAddress;
}

/** Picker tokens use "native" while the receive field uses the 0x sentinel. */
export function matchesSwapAsset(
  token: PortfolioToken | null,
  chainId: number,
  address: string,
): boolean {
  return token?.chainId === chainId && to0xToken(token).toLowerCase() === address.toLowerCase();
}

export function buildFlippedSellToken(args: {
  buyTokenAddress: string;
  buyTokenInfo: { symbol: string; name: string; decimals: number } | null;
  buyTokenPriceUsd: number;
  buyTokenLogoURI?: string;
  buyChainId: number;
  holdings: readonly PortfolioToken[];
}): PortfolioToken | null {
  const address = args.buyTokenAddress.trim();
  if (!args.buyTokenInfo || !address) return null;
  const isNative = address.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase();
  const held = args.holdings.find((token) => matchesSwapAsset(token, args.buyChainId, address));
  return held ?? {
    symbol: args.buyTokenInfo.symbol,
    name: args.buyTokenInfo.name,
    contractAddress: isNative ? "native" : address,
    chainId: args.buyChainId,
    decimals: args.buyTokenInfo.decimals,
    balance: "0",
    balanceFormatted: "0",
    priceUsd: args.buyTokenPriceUsd,
    valueUsd: 0,
    logoUrl: args.buyTokenLogoURI,
  };
}

export function resolveSwapDelegate(
  accountId: string,
  chainId: number,
): Promise<PreparedDelegation | null> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(
      { type: "getDelegationStatus", accountId, chainId },
      (res: any) => {
        if (chrome.runtime.lastError || !res?.success || !res?.delegate) {
          resolve(null);
          return;
        }
        resolve({
          delegate: res.delegate,
          needsAuth: Boolean(res.needsAuthorization),
          onchainDelegate: res.onchainDelegate ?? null,
        });
      },
    );
  });
}
