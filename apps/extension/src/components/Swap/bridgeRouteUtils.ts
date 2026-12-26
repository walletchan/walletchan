import type {
  BungeeManualRoute,
  BungeeQuoteResponse,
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
