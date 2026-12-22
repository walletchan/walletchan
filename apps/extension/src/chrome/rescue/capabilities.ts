// Route policy comes from the built-in registry, never a dapp or RPC response.
import { CHAIN_REGISTRY } from "@/constants/chainRegistry";
import { PRIVATE_RESCUE_ROUTES } from "@/constants/externalUrls";
import type { RescueRelay } from "../types";
import { RescueError } from "./policy";

// Rescue uses a native, 18-decimal EIP-7702 fee payer. Deployment code is
// independently checked on the selected chain before every review and signing.
export const RESCUE_CHAIN_IDS = CHAIN_REGISTRY.filter(
  (c) => c.isEip7702Supported && c.hasNativeToken !== false && c.nativeCurrency.decimals === 18,
).map((c) => c.chainId);

export type { RescueRelay };

export function supportsRescueChain(chainId: number): boolean {
  return RESCUE_CHAIN_IDS.includes(chainId);
}

export function rescueRelays(chainId: number): readonly RescueRelay[] {
  if (!supportsRescueChain(chainId)) return [];
  const route = PRIVATE_RESCUE_ROUTES[chainId];
  return route ? [route.relay, "public"] : ["public"];
}

export function defaultRescueRelay(chainId: number): RescueRelay {
  const relay = rescueRelays(chainId)[0];
  if (!relay) throw new RescueError("Rescue is unavailable on this network.");
  return relay;
}

export function privateRescueEndpoint(chainId: number) {
  const route = PRIVATE_RESCUE_ROUTES[chainId];
  if (!route) throw new RescueError("No private relay on this network.");
  return route.endpoint;
}

export function configuredRescueRelay(chainId: number, rescueUseRpc?: boolean): RescueRelay {
  const relay = defaultRescueRelay(chainId);
  return rescueUseRpc === true ? "public" : relay;
}

export function rescueRelayLabel(relay: RescueRelay): string {
  switch (relay) {
    case "flashbots":
      return "Flashbots";
    case "48club":
      return "48 Club";
    case "public":
      return "Public RPC";
  }
}

export function rescueFeeCap(chainId: number) {
  return chainId === 56 ? 1_000_000_000n : 150_000_000_000n;
}

export function rescueFeeTerms(chainId: number, baseFee: bigint, networkTip?: bigint, relay = defaultRescueRelay(chainId)) {
  const isPublic = relay === "public";
  const tip = isPublic ? networkTip : chainId === 56 ? 100_000_000n : 1_500_000_000n;
  if (tip == null || tip < 0n || baseFee < 0n || (baseFee === 0n && (isPublic ? !tip : chainId !== 56)))
    throw new RescueError("Invalid network fee.");
  const maxFee = baseFee * 2n + tip;
  if (maxFee > rescueFeeCap(chainId))
    throw new RescueError("Network fees are unusually high. Try again later.");
  return { tip, maxFee };
}
