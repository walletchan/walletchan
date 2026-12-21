import type { ReactNode } from "react";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { NetworkSelectorOption } from "@/components/shared/NetworkSelector";

export interface TokenSelectorProps {
  children?: ReactNode;
  holdings: PortfolioToken[];
  selectedToken: PortfolioToken | null;
  onSelect: (token: PortfolioToken) => void;
  excludeAddress?: string;
  chainId: number;
  onCustomAddress?: (address: string) => void;
  onSelectCustomToken?: (token: PortfolioToken) => void;
  resolvedCustomToken?: PortfolioToken | null;
  customTokenLoading?: boolean;
  customTokenError?: string | null;
  chainName?: string;
  isLoadingHoldings?: boolean;
  networkOptions?: readonly NetworkSelectorOption[];
  onOpenChainPicker: () => void;
  onSelectChain?: (chainId: number) => void;
}
