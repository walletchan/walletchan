import type { ResolvedChain } from "../../lib/chains";
import type { CustomChainMeta } from "../localSigning/types";

export function batchChainMetadata(chain: ResolvedChain | undefined): CustomChainMeta | undefined {
  if (!chain?.isCustom) return undefined;
  return {
    name: chain.name,
    nativeCurrency: chain.nativeCurrency,
    explorer: chain.explorer || undefined,
  };
}
