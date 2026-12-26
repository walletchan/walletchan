import type { PortfolioToken } from "@/chrome/portfolio/api";
import { getPortfolioTokenKey } from "@/chrome/portfolio/hiddenTokens";
import { PortfolioTokenRow } from "@/components/PortfolioHoldingRows";
import type { AssetRowPresentationProps } from "./types";

interface TokenRowProps extends AssetRowPresentationProps {
  token: PortfolioToken;
  displayMode?: "token" | "chainBreakdown";
}

export function TokenRow(props: TokenRowProps) {
  const { token } = props;
  return (
    <PortfolioTokenRow
      {...props}
      tokenKey={getPortfolioTokenKey(token.chainId, token.contractAddress)}
    />
  );
}
