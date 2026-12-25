import type { RefObject } from "react";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { EnrichedBridgeChain } from "@/chrome/bridgeChainsResolver";
import { NetworkSelectorScreen } from "@/components/shared/NetworkSelector";
import { TokenPickerContent } from "./TokenPickerContent";
import type { TokenNavigation } from "./TokenPageControls";

interface BridgeChainTokenPickerScreenProps {
  mode: "sell" | "buy";
  panel: "chains" | "tokens";
  backLabel?: string;
  onBack: () => void;
  tokenSearch: string;
  onTokenSearchChange: (value: string) => void;
  tokenSearchRef: RefObject<HTMLInputElement>;
  chains: readonly EnrichedBridgeChain[];
  chainsLoading: boolean;
  currentChainId: number;
  currentChain?: EnrichedBridgeChain;
  currentChainName: string;
  chainTotals: ReadonlyMap<number, number>;
  fundedChainIds: ReadonlySet<number>;
  selectableChainIds?: ReadonlySet<number>;
  onSelectChain: (chainId: number) => void;
  onOpenChainPicker: () => void;
  customToken?: PortfolioToken;
  customLoading: boolean;
  customError?: string;
  visibleHoldings: readonly PortfolioToken[];
  remainingTokens: readonly PortfolioToken[];
  navigation: TokenNavigation;
  tokensLoading: boolean;
  tokensStale: boolean;
  isSelectedToken: (token: PortfolioToken) => boolean;
  resolveLogo: (url: string | undefined) => string | undefined;
  onSelectToken: (token: PortfolioToken) => void;
}

export function BridgeChainTokenPickerScreen({
  mode,
  panel,
  backLabel = "Back to Swap / Bridge",
  onBack,
  tokenSearch,
  onTokenSearchChange,
  tokenSearchRef,
  chains,
  chainsLoading,
  currentChainId,
  currentChain,
  currentChainName,
  chainTotals,
  fundedChainIds,
  selectableChainIds,
  onSelectChain,
  onOpenChainPicker,
  customToken,
  customLoading,
  customError,
  visibleHoldings,
  remainingTokens,
  navigation,
  tokensLoading,
  tokensStale,
  isSelectedToken,
  resolveLogo,
  onSelectToken,
}: BridgeChainTokenPickerScreenProps) {
  if (panel === "chains") {
    return (
      <NetworkSelectorScreen
        variant="transfer"
        title={mode === "sell" ? "Select sell chain" : "Select receive chain"}
        networks={chains.map((chain) => ({
          chainId: chain.chainId,
          name: chain.name,
          nativeSymbol: chain.currency?.symbol,
          balanceUsd: chainTotals.get(chain.chainId) ?? 0,
          isFunded: fundedChainIds.has(chain.chainId),
          isSelectable:
            !selectableChainIds || selectableChainIds.has(chain.chainId),
          iconUrl: chain.icon ?? chain.logoURI,
          iconBg: chain.bgColor,
        }))}
        selectedChainId={currentChainId}
        onSelect={(chainId) => {
          if (chainId !== null) onSelectChain(chainId);
        }}
        onBack={onBack}
        isLoading={chainsLoading}
      />
    );
  }

  return (
    <TokenPickerContent
      title={mode === "sell" ? "Pay with" : "Receive"}
      onBack={onBack}
      backLabel={backLabel}
      chainId={currentChainId}
      chainName={currentChainName}
      onOpenNetworkPicker={onOpenChainPicker}
      inputRef={tokenSearchRef}
      search={tokenSearch}
      onSearchChange={onTokenSearchChange}
      holdings={visibleHoldings}
      catalog={remainingTokens}
      navigation={navigation}
      loading={tokensStale || tokensLoading || chainsLoading}
      noNetworks={!currentChain && !chainsLoading && chains.length === 0}
      customToken={customToken}
      customLoading={customLoading}
      customError={customError}
      isSelectedToken={isSelectedToken}
      resolveLogo={resolveLogo}
      onSelectToken={onSelectToken}
    />
  );
}
