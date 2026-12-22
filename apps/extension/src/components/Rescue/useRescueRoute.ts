import { useMemo, useState } from "react";
import { getVisibleChains, getResolvedChainById } from "@/lib/chains";
import { useNetworks } from "@/contexts/NetworksContext";
import { supportsRescueChain } from "@/chrome/rescue/capabilities";

export function nativeSymbol(id: number) {
  return getResolvedChainById(id, undefined)?.nativeCurrency.symbol ?? "native";
}


export function useRescueRoute(chains: number[]) {
  const { networksInfo } = useNetworks();
  const networks = useMemo(
    () =>
      getVisibleChains(networksInfo)
        .filter((chain) => !chain.isCustom && supportsRescueChain(chain.chainId))
        .map((chain) => chain.chainId),
    [networksInfo],
  );
  // The account form resolves names on its chosen network. During review
  // the selected assets alone determine the network, even if settings change.
  const [selected, changeChain] = useState(1);
  const chainId = chains[0] ?? (networks.includes(selected) ? selected : (networks[0] ?? 1));
  const networkError = networks.includes(chainId) && chains.every((id) => networks.includes(id))
    ? ""
    : networks.length
      ? "This network is disabled. Update your selection."
      : "Enable a supported network in Settings to rescue assets.";
  return { chainId, networks, changeChain, networkError };
}
