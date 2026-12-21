import { Box, HStack, Text } from "@chakra-ui/react";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { AddTokensButton } from "@/components/MultiToken/AddTokensButton";
import TokenSelector from "@/components/Swap/TokenSelector";
import type { NetworkSelectorOption } from "@/components/shared/NetworkSelector";
import { AmountSection } from "./AmountSection";
import type { TransferPreparation } from "./hooks/useTransferPreparation";

interface TokenSelectionSectionProps {
  preparation: TransferPreparation;
  onAddTokens?: () => void;
  selectedChainId: number;
  chainName: string;
  token: PortfolioToken | null;
  holdings: PortfolioToken[];
  holdingsLoading: boolean;
  resolvedCustomToken: PortfolioToken | null;
  customTokenLoading: boolean;
  customTokenError: string | null;
  networkOptions: readonly NetworkSelectorOption[];
  onOpenNetworkPicker: () => void;
  onSelectChain: (chainId: number) => void;
  onSelectToken: (token: PortfolioToken) => void;
  onResolveCustomAddress: (address: string) => Promise<void>;
  onSelectCustomToken: (token: PortfolioToken) => void;
}

export function TokenSelectionSection({
  preparation,
  selectedChainId,
  onAddTokens,
  chainName,
  token,
  holdings,
  holdingsLoading,
  resolvedCustomToken,
  customTokenLoading,
  customTokenError,
  networkOptions,
  onOpenNetworkPicker,
  onSelectChain,
  onSelectToken,
  onResolveCustomAddress,
  onSelectCustomToken,
}: TokenSelectionSectionProps) {
  const insufficient = parseFloat(preparation.amount) > 0 && !preparation.isAmountValid();
  return (
    <Box role="group" aria-label="You send">
      <HStack justify="space-between" mb={1} minH="32px">
        <Text fontSize="sm" fontWeight="600" color="fg.secondary">
          You send
        </Text>
        <AddTokensButton label="Send multiple" size="sm" onClick={onAddTokens} />
      </HStack>
      <TokenSelector
        holdings={holdings}
        chainId={selectedChainId}
        selectedToken={token}
        onSelect={onSelectToken}
        onCustomAddress={onResolveCustomAddress}
        onSelectCustomToken={onSelectCustomToken}
        resolvedCustomToken={resolvedCustomToken}
        customTokenLoading={customTokenLoading}
        customTokenError={customTokenError}
        chainName={chainName}
        isLoadingHoldings={holdingsLoading}
        networkOptions={networkOptions}
        onOpenChainPicker={onOpenNetworkPicker}
        onSelectChain={onSelectChain}
      >
        <AmountSection token={token} preparation={preparation} insufficient={insufficient} />
      </TokenSelector>
      {insufficient && (
        <Text role="alert" fontSize="xs" color="chart.negative" fontWeight="600" mt={1}>
          Insufficient balance
        </Text>
      )}
    </Box>
  );
}
