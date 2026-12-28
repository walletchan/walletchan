import SlippageSettings from "./SlippageSettings";
import { Box, HStack, Text } from "@chakra-ui/react";
import type { TokenInfo } from "@/chrome/swapApi";
import LoadingDots from "@/components/LoadingDots";
import { AssetSelector } from "@/components/shared/AssetSelector";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { AdaptiveAmountInput } from "../shared/AmountControls";
import { formatOutputAmount } from "./swapViewUtils";

interface BuyTokenCardProps {
  buyTokenInfo: TokenInfo | null;
  buyTokenLogoURI?: string;
  buyChainId: number;
  unifiedBuyAmount?: string;
  quoteLoading: boolean;
  hasQuote: boolean;
  outputUsd: number;
  priceImpact: number | null;
  slippageBps: number;
  onSlippageChange: (bps: number) => void;
  onOpenChainPicker: () => void;
  onOpenTokenPicker: () => void;
}

export function BuyTokenCard({
  buyTokenInfo,
  buyTokenLogoURI,
  buyChainId,
  unifiedBuyAmount,
  quoteLoading,
  hasQuote,
  outputUsd,
  priceImpact,
  slippageBps,
  onSlippageChange,
  onOpenChainPicker,
  onOpenTokenPicker,
}: BuyTokenCardProps) {
  const showImpact = hasQuote && buyTokenInfo && priceImpact !== null;
  const output = unifiedBuyAmount && buyTokenInfo
    ? formatOutputAmount(unifiedBuyAmount, buyTokenInfo.decimals)
    : "";

  return (
    <Box role="group" aria-label="You receive">
      <HStack justify="space-between" mb={1} mt={-1}>
        <Text fontSize="sm" fontWeight="600" color="fg.secondary">You receive</Text>
        <SlippageSettings slippageBps={slippageBps} onSlippageChange={onSlippageChange} />
      </HStack>
      <AssetSelector
        chainId={buyChainId}
        token={buyTokenInfo && { symbol: buyTokenInfo.symbol, logoUrl: buyTokenLogoURI }}
        onOpenChainPicker={onOpenChainPicker}
        onOpenTokenPicker={onOpenTokenPicker}
      >
        <HStack position="relative" h={showImpact ? "40px" : "var(--asset-row-height, 50px)"} minW={0}>
          <AdaptiveAmountInput
            aria-label="Estimated amount to receive"
            placeholder={quoteLoading ? "" : "0.0"}
            value={output}
            isReadOnly
          />
          {hasQuote && outputUsd > 0 && (
            <Text
              maxW="40%"
              isTruncated
              fontSize="xs"
              color="fg.secondary"
              fontWeight="600"
              title={`~${formatUsd(outputUsd)}`}
            >
              ~{formatUsd(outputUsd)}
            </Text>
          )}
          {quoteLoading && !unifiedBuyAmount && (
            <HStack role="status" position="absolute" inset={0} justify="center" spacing={1.5} pointerEvents="none">
              <LoadingDots color="fg.muted" />
              <Text fontSize="xs" color="fg.muted" fontWeight="600">Finding the best route</Text>
            </HStack>
          )}
        </HStack>
        {showImpact && (
          <Text
            pb={2}
            lineHeight="short"
            textAlign="right"
            fontSize="xs"
            fontWeight="600"
            color={priceImpact > 10 ? "chart.negative" : priceImpact > 3 ? "orange.500" : "fg.secondary"}
          >
            {priceImpact <= -0.005
              ? `${Math.abs(priceImpact).toFixed(2)}% better than market`
              : `${Math.max(0, priceImpact).toFixed(2)}% price impact`}
          </Text>
        )}
      </AssetSelector>
    </Box>
  );
}
