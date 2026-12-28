import {
  socketWalletFee,
  type BungeeManualRoute,
  type BungeeQuoteResponse,
} from "@walletchan/shared/bungee";

export type ExecutableBridgeRoute = BungeeManualRoute;

/**
 * Socket Swap V3 returns executable tx routes in result.manualRoutes[0] via
 * our backend adapter. The legacy auto/submit flow is intentionally ignored.
 */
export function getExecutableBridgeRoute(
  quote: BungeeQuoteResponse | null | undefined,
): ExecutableBridgeRoute | null {
  return quote?.result?.manualRoutes?.[0] ?? null;
}

/** Only legacy proxies omit walletFee. An explicit null must stay fee-free. */
export function bridgeImpactQuote(quote: BungeeQuoteResponse, route: BungeeManualRoute) {
  const fee = route.walletFee === undefined
    ? socketWalletFee(route.socketRoute, quote.feeBps)
    : route.walletFee;
  return {
    sellToken: quote.result.input?.token?.address,
    sellAmount: quote.result.input?.amount,
    buyToken: route.output?.token?.address,
    buyAmount: route.output?.amount,
    feeBps: quote.feeBps,
    fees: fee ? { integratorFee: { ...fee, type: "volume" } } : {},
  };
}
