import { getNativeAssetLogoUrl, type ResolvedChain } from "@/lib/chains";
import type { PortfolioToken } from "./api";

// Remote SVGs cannot pass the avatar cache's raster-only policy.
export function withNativeLogo(
  token: PortfolioToken,
  chain: ResolvedChain | undefined,
): PortfolioToken {
  if (!chain) return token;
  const icon = getNativeAssetLogoUrl(chain.nativeCurrency.symbol, chain.icon);
  const logoUrl = icon.startsWith("/chainIcons/") ? icon : token.logoUrl || icon;
  return logoUrl && logoUrl !== token.logoUrl ? { ...token, logoUrl } : token;
}
