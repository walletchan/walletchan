import { Box, HStack, Text } from "@chakra-ui/react";
import { AddTokensButton } from "../MultiToken/AddTokensButton";
import { AmountEntry } from "../shared/AmountControls";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { AssetSelector } from "@/components/shared/AssetSelector";

interface SellTokenCardProps {
  onAddTokens?: () => void;
  sellToken: PortfolioToken | null;
  sellChainId: number;
  sellAmount: string;
  sellTokenAmount: string;
  isUsdMode: boolean;
  hasPrice: boolean;
  sellBalance: number;
  sliderValue: number;
  insufficientBalance: boolean;
  sellAmountNumber: number;
  onOpenChainPicker: () => void;
  onOpenTokenPicker: () => void;
  onToggleMode: () => void;
  onAmountChange: (value: string) => void;
  onMax: () => void;
  onSliderChange: (value: number) => void;
}

export function SellTokenCard({
  sellToken, onAddTokens,
  sellChainId,
  sellAmount,
  sellTokenAmount,
  isUsdMode,
  hasPrice,
  sellBalance,
  sliderValue,
  insufficientBalance,
  sellAmountNumber,
  onOpenChainPicker,
  onOpenTokenPicker,
  onToggleMode,
  onAmountChange,
  onMax,
  onSliderChange,
}: SellTokenCardProps) {
  const parsedSellAmount = parseFloat(sellAmount);
  const convertedAmount =
    sellToken && hasPrice && Number.isFinite(parsedSellAmount) && parsedSellAmount > 0
      ? isUsdMode
        ? `${Number(parseFloat(sellTokenAmount).toPrecision(6)).toLocaleString(
            "en-US",
            { maximumFractionDigits: 6 },
          )} ${sellToken.symbol.toUpperCase()}`
        : formatUsd(parsedSellAmount * sellToken.priceUsd)
      : null;
  const canToggleMode = Boolean(sellToken && hasPrice);
  const modeSwitchLabel =
    convertedAmount ??
    (isUsdMode ? sellToken?.symbol.toUpperCase() ?? "TOKEN" : "USD");

  return (
    <Box role="group" aria-label="You pay">
      <HStack justify="space-between" mb={1} minH="32px">
        <Text fontSize="sm" fontWeight="600" color="fg.secondary">
          You pay
        </Text>
        <AddTokensButton label="Swap multiple" size="sm" onClick={onAddTokens} />
      </HStack>
      <AssetSelector
        chainId={sellChainId}
        token={sellToken}
        onOpenChainPicker={onOpenChainPicker}
        onOpenTokenPicker={onOpenTokenPicker}
      >
        <AmountEntry
          label="Amount to pay"
          amount={sellAmount}
          token={sellToken}
          sliderLabel="Percentage of balance to swap"
          sliderValue={sellBalance > 0 ? sliderValue : undefined}
          onSliderChange={onSliderChange}
          isUsdMode={isUsdMode}
          canToggleMode={canToggleMode}
          modeSwitchLabel={modeSwitchLabel}
          onAmountChange={onAmountChange}
          onToggleMode={onToggleMode}
          onMax={onMax}
        />
      </AssetSelector>

      {insufficientBalance && sellAmountNumber > 0 && (
        <Text fontSize="xs" color="chart.negative" fontWeight="700" mt={1}>
          Insufficient balance
        </Text>
      )}
    </Box>
  );
}
