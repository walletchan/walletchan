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
  onOpenChainPicker,
  onOpenTokenPicker,
}: BuyTokenCardProps) {
  const output = unifiedBuyAmount && buyTokenInfo
    ? formatOutputAmount(unifiedBuyAmount, buyTokenInfo.decimals)
    : "";

  return (
    <Box role="group" aria-label="You receive">
      <HStack mb={1.5} justify="space-between" minH="22px">
        <Text fontSize="sm" fontWeight="600" color="fg.secondary" flexShrink={0}>
          You receive
        </Text>
        {hasQuote && buyTokenInfo && priceImpact !== null && (
          <Text
            minW={0}
            textAlign="right"
            fontSize="xs"
            fontWeight="600"
            color={priceImpact > 10 ? "chart.negative" : priceImpact > 3 ? "orange.500" : "fg.secondary"}
          >
            {priceImpact > 0
              ? `${priceImpact.toFixed(2)}% price impact`
              : `${Math.abs(priceImpact).toFixed(2)}% better than market`}
          </Text>
        )}
      </HStack>
      <AssetSelector
        chainId={buyChainId}
        token={buyTokenInfo && { symbol: buyTokenInfo.symbol, logoUrl: buyTokenLogoURI }}
        onOpenChainPicker={onOpenChainPicker}
        onOpenTokenPicker={onOpenTokenPicker}
      >
        <HStack position="relative" h="var(--asset-row-height, 50px)" minW={0}>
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
            <Box position="absolute" left="50%" top="50%" transform="translate(-50%, -50%)" pointerEvents="none">
              <LoadingDots />
            </Box>
          )}
        </HStack>
      </AssetSelector>
    </Box>
  );
}
