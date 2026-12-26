import { fetchPortfolio, type PortfolioToken } from "./api";
import { buildMetadataRequests, buildNativePriceRequests } from "./tokenPageEnrichment";
import { applyWchanPriceFallback } from "./wchanPrice";
import { getCustomTokens, type CustomToken } from "../customTokenStorage";
import { getHiddenPortfolioTokenKeys, getPortfolioTokenKey } from "./hiddenTokens";
import { getRecentReceivedTokens } from "./recentTokens";
import { getStoredNetworksInfo, getVisibleChains } from "@/lib/chains";
import {
  resolveCustomNativePricesBatch,
  resolveErc20PricesBatch,
  resolveTokenMetadataBatch,
} from "./catalogEnrichment";
import {
  applyTokenMetadata,
  applyErc20Prices,
  filterRetiredHoldings,
  finalizePortfolioTokens,
  isNativeToken,
  isTestnetChain,
} from "./catalogTransforms";
import type {
  LoadPortfolioTokenCatalogOptions,
  PortfolioTokenCatalog,
  TokenMetadata,
} from "./catalogTypes";

export type { LoadPortfolioTokenCatalogOptions, PortfolioTokenCatalog } from "./catalogTypes";

/** Render local metadata immediately while the RPC balance is pending. */
export function customTokenPlaceholder(ct: CustomToken): PortfolioToken {
  return {
    symbol: ct.symbol,
    name: ct.name,
    contractAddress: ct.contractAddress,
    chainId: ct.chainId,
    decimals: ct.decimals,
    balance: "0",
    balanceFormatted: "0",
    priceUsd: 0,
    valueUsd: 0,
    logoUrl: undefined,
  };
}

/**
 * Shared portfolio token catalog used by Holdings, Send, and Swap.
 *
 * It merges:
 * - website portfolio API tokens
 * - user-added custom ERC-20s not returned by the API
 * - native token placeholders for visible custom chains
 */
export async function loadPortfolioTokenCatalog(
  address: string,
  options: LoadPortfolioTokenCatalogOptions = {},
): Promise<PortfolioTokenCatalog> {
  const enrich = options.enrich ?? true;
  const includeErc20PriceFallback =
    options.includeErc20PriceFallback ?? true;
  const shouldEnrichToken = (token: PortfolioToken) =>
    !options.enrichTokenKeys ||
    options.enrichTokenKeys.has(
      getPortfolioTokenKey(token.chainId, token.contractAddress),
    );
  const [
    portfolioResult,
    customTokens,
    networksInfo,
    recentReceived,
    hiddenTokenKeys,
  ] =
    await Promise.all([
      fetchPortfolio(address, options.signal, {
        forceRefresh: options.forceRefresh,
      }).then(
        (data) => ({ ok: true as const, data }),
        (err) => ({ ok: false as const, err }),
      ),
      getCustomTokens(),
      getStoredNetworksInfo(),
      getRecentReceivedTokens(),
      getHiddenPortfolioTokenKeys(),
    ]);

  const excludedKeys = options.includeHidden ? new Set<string>() : hiddenTokenKeys;
  const apiUnavailable = !portfolioResult.ok;
  if (apiUnavailable && options.signal?.aborted) throw portfolioResult.err;
  if (apiUnavailable) {
    console.warn("[portfolio] API unavailable, falling back to onchain native balances:", portfolioResult.err);
  }
  const data = portfolioResult.ok
    ? portfolioResult.data
    : {
        tokens: [],
        defiPositions: [],
        totalValueUsd: 0,
        tokenCount: 0,
        omittedTokenCount: 0,
        omittedTokenValueUsd: 0,
        omittedTokenValueUsdByChain: {},
        truncated: false,
      };

  const customTokenKeys = new Set(
    customTokens.map((ct) =>
      getPortfolioTokenKey(ct.chainId, ct.contractAddress),
    ),
  );
  const recentReceivedTokenKeys = new Set(
    recentReceived.map((rt) =>
      getPortfolioTokenKey(rt.chainId, rt.contractAddress),
    ),
  );

  const apiTokenKeys = new Set(
    data.tokens.map((t) =>
      getPortfolioTokenKey(t.chainId, t.contractAddress),
    ),
  );

  const customAsPortfolio: PortfolioToken[] = customTokens
    .filter(
      (ct) =>
        !apiTokenKeys.has(
          getPortfolioTokenKey(ct.chainId, ct.contractAddress),
        ),
    )
    .map(customTokenPlaceholder);

  // Tokens the user just received in a recently-confirmed tx but the
  // upstream portfolio API hasn't re-indexed yet. Stubbed with whatever
  // metadata the extractor cached at receipt time — the on-chain balance
  // pass writes the live balance and Coingecko fills in price + logo on
  // the next render. Auto-expires after 5 min (see `recentTokens.ts`).
  const recentAsPortfolio: PortfolioToken[] = recentReceived
    .filter((rt) => {
      const key = getPortfolioTokenKey(rt.chainId, rt.contractAddress);
      return !apiTokenKeys.has(key) && !customTokenKeys.has(key);
    })
    .map((rt) => ({
      symbol: rt.symbol ?? "",
      name: rt.name ?? rt.symbol ?? "",
      contractAddress: rt.contractAddress,
      chainId: rt.chainId,
      decimals: rt.decimals ?? 18,
      balance: "0",
      balanceFormatted: "0",
      priceUsd: 0,
      valueUsd: 0,
      logoUrl: rt.logoUrl,
    }));

  const holdings = filterRetiredHoldings(
    [...data.tokens, ...customAsPortfolio, ...recentAsPortfolio],
    data,
    networksInfo,
  );
  const metadataRequests = buildMetadataRequests(holdings.tokens.filter(shouldEnrichToken));
  const resolvedTokenMetadata = enrich
    ? await resolveTokenMetadataBatch(metadataRequests)
    : new Map<string, TokenMetadata>();

  const { tokens: mergedTokens, defiPositions } = await applyWchanPriceFallback(
    holdings.tokens.map((token) =>
      applyTokenMetadata(
        token,
        resolvedTokenMetadata.get(
          `${token.chainId}-${token.contractAddress.toLowerCase()}`,
        ),
      ),
    ),
    holdings.defiPositions,
  );
  const existingNativeChainIds = new Set(
    mergedTokens.filter(isNativeToken)
      .map((t) => t.chainId),
  );

  const visibleChains = getVisibleChains(networksInfo);
  const visibleChainsById = new Map(
    visibleChains.map((chain) => [chain.chainId, chain] as const),
  );

  // Add a native token placeholder for every visible chain the API didn't
  // already cover. The upstream portfolio API only returns data for a handful
  // of chains, so without this we'd silently skip native balances on every
  // other built-in chain (MegaETH, BNB, Arbitrum, …) plus all user-added
  // custom chains.
  const missingNativeTokens: PortfolioToken[] = visibleChains
    .filter(
      (chain) =>
        chain.hasNativeToken && !existingNativeChainIds.has(chain.chainId),
    )
    .map((chain) => ({
      symbol: chain.nativeCurrency.symbol,
      name: chain.nativeCurrency.name,
      contractAddress: "native",
      chainId: chain.chainId,
      decimals: chain.nativeCurrency.decimals,
      balance: "0",
      balanceFormatted: "0",
      priceUsd: 0,
      valueUsd: 0,
      logoUrl: undefined,
    }));

  function finalize(tokens: PortfolioToken[]): PortfolioTokenCatalog {
    const { visibleTokens, allTokenKeys } = finalizePortfolioTokens(
      tokens,
      excludedKeys,
      networksInfo,
    );
    const totalValueUsd =
      visibleTokens.reduce((sum, t) => sum + t.valueUsd, 0) +
      defiPositions.reduce((sum, p) => sum + p.valueUsd, 0) +
      holdings.omittedTokenValueUsd;

    return {
      tokens: visibleTokens,
      defiPositions,
      totalValueUsd,
      omittedTokenCount: data.omittedTokenCount,
      omittedTokenValueUsd: holdings.omittedTokenValueUsd,
      omittedTokenValueUsdByChain: holdings.omittedTokenValueUsdByChain,
      customTokenKeys,
      recentReceivedTokenKeys,
      allTokenKeys,
      hiddenTokenKeys,
      apiUnavailable,
    };
  }

  const tokens = [...mergedTokens, ...missingNativeTokens];
  if (!enrich) return finalize(tokens);

  const nativePriceRequests = buildNativePriceRequests(tokens, visibleChainsById, networksInfo);
  const resolvedNativePrices = await resolveCustomNativePricesBatch(
    nativePriceRequests,
  );

  const tokensWithCustomNativePrices = tokens.map((token) => {
    const chain = visibleChainsById.get(token.chainId);
    if (!isNativeToken(token) || !chain || token.priceUsd > 0) {
      return token;
    }

    const { priceUsd, logoUrl } =
      resolvedNativePrices.get(token.chainId) || { priceUsd: 0 };
    if (priceUsd <= 0) return token;

    const balanceNum = parseFloat(token.balance || "0");
    return {
      ...token,
      priceUsd,
      valueUsd: balanceNum > 0 ? balanceNum * priceUsd : 0,
      logoUrl: token.logoUrl || logoUrl,
    };
  });

  const erc20PriceRequests = includeErc20PriceFallback
    ? Array.from(
        new Map(
          tokensWithCustomNativePrices
            .filter(
              (token) =>
                !isNativeToken(token) &&
                shouldEnrichToken(token) &&
                token.priceUsd <= 0 &&
                visibleChainsById.has(token.chainId) &&
                !isTestnetChain(token.chainId, networksInfo) &&
                /^0x[a-fA-F0-9]{40}$/.test(token.contractAddress),
            )
            .map((token) => {
              const addr = token.contractAddress.toLowerCase();
              return [
                `${token.chainId}-${addr}`,
                { chainId: token.chainId, contractAddress: addr },
              ] as const;
            }),
        ).values(),
      )
    : [];

  const resolvedErc20Prices = await resolveErc20PricesBatch(erc20PriceRequests);

  const tokensWithErc20Prices = applyErc20Prices(tokensWithCustomNativePrices, resolvedErc20Prices);

  return finalize(tokensWithErc20Prices);
}
