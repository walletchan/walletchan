import { useMemo } from "react";
import { useNetworks } from "@/contexts/NetworksContext";
import { getVisibleChains } from "@/lib/chains";

/** Match Home's snapshot only for the same visible networks and RPC configuration. */
export function useHoldingsChainKey() {
  const { networksInfo } = useNetworks();
  return useMemo(
    () =>
      getVisibleChains(networksInfo)
        .map(
          (chain) =>
            `${chain.chainId}:${chain.name}:${chain.rpcUrl}:${chain.nativeCurrency.symbol}:${chain.hidden}`,
        )
        .sort()
        .join("|"),
    [networksInfo],
  );
}
