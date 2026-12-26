import { swapFeePercent } from "./quotedFee";
import { useState } from "react";
import { Box, HStack, Text, VStack } from "@chakra-ui/react";
import { formatUnits } from "viem";
import type { SwapQuoteResponse } from "@/chrome/swapApi";
import { MinimumReceived } from "./MinimumReceived";

function humanizeSource(source: string): string {
  return source.replace(/_/g, " ");
}

function formatAmount(amount: string, decimals: number): string {
  const formatted = formatUnits(BigInt(amount), decimals);
  const num = parseFloat(formatted);
  if (num === 0) return "0";
  if (num < 0.000001) return "< 0.000001";
  return num.toFixed(6).replace(/\.?0+$/, "");
}

interface SwapQuoteDisplayProps {
  quote: SwapQuoteResponse;
  buyTokenSymbol: string;
  buyTokenDecimals: number;
  sellTokenSymbol: string;
  sellTokenDecimals: number;
  buyTokenPriceUsd?: number;
}

export default function SwapQuoteDisplay({
  quote,
  buyTokenSymbol,
  buyTokenDecimals,
  sellTokenSymbol,
  sellTokenDecimals,
  buyTokenPriceUsd,
}: SwapQuoteDisplayProps) {
  const [isOpen, setIsOpen] = useState(false);

  const minBuyAmount = formatAmount(quote.minBuyAmount, buyTokenDecimals);
  const minBuyUsd = (() => {
    if (!buyTokenPriceUsd || buyTokenPriceUsd <= 0) return null;
    const num = parseFloat(formatUnits(BigInt(quote.minBuyAmount), buyTokenDecimals));
    const usd = num * buyTokenPriceUsd;
    if (usd < 0.01 && usd > 0) return "<$0.01";
    return `~$${usd.toFixed(2)}`;
  })();
  const integratorFee = quote.fees?.integratorFee;
  const zeroExFee = quote.fees?.zeroExFee;

  const isFeeInBuyToken = integratorFee
    ? integratorFee.token.toLowerCase() === quote.buyToken.toLowerCase()
    : false;
  const feeTokenDecimals = isFeeInBuyToken ? buyTokenDecimals : sellTokenDecimals;
  const feeTokenSymbol = isFeeInBuyToken ? buyTokenSymbol : sellTokenSymbol;
  const walletFeePercent = swapFeePercent(quote);
  const sources = quote.route?.fills?.map((f) => f.source) ?? [];
  const uniqueSources = [...new Set(sources)];

  return (
    <MinimumReceived
      minBuyAmount={minBuyAmount}
      buyTokenSymbol={buyTokenSymbol}
      minBuyUsd={minBuyUsd}
      isOpen={isOpen}
      onToggle={() => setIsOpen((v) => !v)}
    >
      {/* Wallet Fee — always show */}
      <VStack spacing={1} align="stretch">
        <HStack justify="space-between">
          <Text
            fontSize="xs"
            fontWeight="600"
            color="fg.secondary"
          >
            Wallet Fee
          </Text>
          <Text fontSize="sm" fontWeight="500">
            {walletFeePercent}%
          </Text>
        </HStack>
        {(integratorFee || zeroExFee) && (
          <VStack spacing={0} align="stretch" pl={2}>
            {[
              integratorFee && { label: "WalletChan", fee: integratorFee },
              zeroExFee && { label: "0x Protocol", fee: zeroExFee },
            ]
              .filter(Boolean)
              .map((item, i, arr) => (
                <HStack
                  key={item!.label}
                  justify="space-between"
                  position="relative"
                  pl={4}
                  py={0.5}
                >
                  {/* Vertical line */}
                  <Box
                    position="absolute"
                    left="0"
                    top="0"
                    bottom={i === arr.length - 1 ? "50%" : "0"}
                    w="0"
                    borderLeft="2px solid"
                    borderColor="text.tertiary"
                  />
                  {/* Horizontal branch */}
                  <Box
                    position="absolute"
                    left="0"
                    top="50%"
                    w="10px"
                    h="0"
                    borderTop="2px solid"
                    borderColor="text.tertiary"
                  />
                  <Text fontSize="xs" color="text.tertiary" fontWeight="500">
                    {item!.label}
                  </Text>
                  <Text fontSize="xs" fontWeight="500" color="text.tertiary">
                    {formatAmount(item!.fee.amount, feeTokenDecimals)}{" "}
                    {feeTokenSymbol}
                  </Text>
                </HStack>
              ))}
          </VStack>
        )}
      </VStack>

      {/* Route */}
      {uniqueSources.length > 0 && (
        <HStack justify="space-between" align="flex-start" spacing={2}>
          <Text
            fontSize="xs"
            fontWeight="600"
            color="fg.secondary"
            flexShrink={0}
            pt="2px"
          >
            Route
          </Text>
          <VStack spacing={0.5} align="center">
            {uniqueSources.map((source, i) => (
              <Box key={i} display="contents">
                {i > 0 && (
                  <Text
                    fontSize="xs"
                    color="text.tertiary"
                    fontWeight="bold"
                    lineHeight="1"
                  >
                    ↓
                  </Text>
                )}
                <Box
                  px={1.5}
                  py={0.5}
                  border="1px solid"
                  borderColor="border.default"
                  borderRadius="md"
                  fontSize="xs"
                  fontWeight="700"
                  whiteSpace="nowrap"
                >
                  {humanizeSource(source)}
                </Box>
              </Box>
            ))}
          </VStack>
        </HStack>
      )}
    </MinimumReceived>
  );
}
