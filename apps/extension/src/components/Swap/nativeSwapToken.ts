import { getNativeAssetMeta } from "@/lib/chains";
import type { NetworksInfo } from "@/types";

// Seed the correct native currency before the holdings request resolves.
export function nativeSwapToken(chainId: number, networksInfo: NetworksInfo | undefined) {
  const meta = getNativeAssetMeta(chainId, networksInfo);
  if (!meta) return null;
  return {
    ...meta, chainId, contractAddress: "native", balance: "0", balanceFormatted: "0",
    valueUsd: 0, priceUsd: 0,
  };
}
