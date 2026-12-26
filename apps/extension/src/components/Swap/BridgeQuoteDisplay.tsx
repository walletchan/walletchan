import { bridgeExtraValue, feePercentFromBps } from "./quotedFee";
import { useState } from "react";
import { Box, HStack, Text, VStack } from "@chakra-ui/react";
import { formatUnits } from "viem";
import type { BungeeQuoteResponse } from "@walletchan/shared/bungee";
import { getExecutableBridgeRoute } from "./bridgeRouteUtils";
import { MinimumReceived } from "./MinimumReceived";

function formatAmount(amount: string, decimals: number): string {
  try {
    const formatted = formatUnits(BigInt(amount), decimals);
    const num = parseFloat(formatted);
    if (num === 0) return "0";
    if (num < 0.000001) return "< 0.000001";
    return num.toFixed(6).replace(/\.?0+$/, "");
  } catch {
    return "0";
  }
}

interface BridgeQuoteDisplayProps {
  quote: BungeeQuoteResponse;
  buyTokenSymbol: string;
  buyTokenDecimals: number;
  buyTokenPriceUsd?: number;
  /** User-selected slippage in bps (100 = 1%). Used ONLY when Socket omits
   *  `output.minAmountOut` — when present we trust whatever Bungee returns. */
  slippageBps: number;
  /** Source chain native symbol (e.g., "ETH") used to label the bridge
   *  protocol fee paid as msg.value with the source tx. */
  sourceNativeSymbol?: string;
  /** Source chain native USD price — when available, render the protocol
   *  fee with a dollar equivalent so users understand the cost. */
  sourceNativePriceUsd?: number;
}

export default function BridgeQuoteDisplay({
  quote,
  buyTokenSymbol,
  buyTokenDecimals,
  buyTokenPriceUsd,
  slippageBps,
  sourceNativeSymbol,
  sourceNativePriceUsd,
}: BridgeQuoteDisplayProps) {
  const [isOpen, setIsOpen] = useState(false);

  const route = getExecutableBridgeRoute(quote);
  if (!route) return null;

  // Trust Socket's `output.minAmountOut` when present. Only when it's truly
  // omitted do we fall back to deriving the floor locally from the user-
  // selected slippage so the UI doesn't restate the expected amount.
  const amountWei = route.output.amount;
  const apiMin = route.output.minAmountOut;
  const minBuyAmountWei = (() => {
    if (apiMin) return apiMin;
    try {
      const derived =
        (BigInt(amountWei) * BigInt(10_000 - slippageBps)) / 10_000n;
      return derived.toString();
    } catch {
      return amountWei;
    }
  })();
  const minBuyAmount = formatAmount(minBuyAmountWei, buyTokenDecimals);
  const minBuyUsd = (() => {
    if (!buyTokenPriceUsd || buyTokenPriceUsd <= 0) return null;
    try {
      const num = parseFloat(formatUnits(BigInt(minBuyAmountWei), buyTokenDecimals));
      const usd = num * buyTokenPriceUsd;
      if (usd < 0.01 && usd > 0) return "<$0.01";
      return `~$${usd.toFixed(2)}`;
    } catch {
      return null;
    }
  })();

  const routeName = route.routeDetails?.name ?? "Bungee";
  const walletFeePercent = feePercentFromBps(quote);
  const protocolFeeWei = bridgeExtraValue(route.txData?.value, quote.result.input);
  const protocolFeeNative =
    protocolFeeWei > 0n ? formatUnits(protocolFeeWei, 18) : null;
  const protocolFeeUsd = (() => {
    if (!protocolFeeNative || !sourceNativePriceUsd || sourceNativePriceUsd <= 0)
      return null;
    const usd = parseFloat(protocolFeeNative) * sourceNativePriceUsd;
    if (usd <= 0) return null;
    if (usd < 0.01) return "<$0.01";
    return `$${usd.toFixed(2)}`;
  })();
  const protocolFeeDisplay = protocolFeeWei > 0n
    ? `${formatAmount(protocolFeeWei.toString(), 18)} ${sourceNativeSymbol ?? "ETH"}`
    : null;

  return (
    <MinimumReceived
      minBuyAmount={minBuyAmount}
      buyTokenSymbol={buyTokenSymbol}
      minBuyUsd={minBuyUsd}
      isOpen={isOpen}
      onToggle={() => setIsOpen((v) => !v)}
    >
      {walletFeePercent !== null && (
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
      )}

      <HStack justify="space-between">
        <Text
          fontSize="xs"
          fontWeight="600"
          color="fg.secondary"
        >
          Route
        </Text>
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
          {routeName}
        </Box>
      </HStack>

      {protocolFeeDisplay && (
        <HStack justify="space-between">
          <Text
            fontSize="xs"
            fontWeight="600"
            color="fg.secondary"
          >
            Bridge Fee
          </Text>
          <VStack spacing={0} align="flex-end">
            <Text fontSize="xs" fontWeight="700">
              {protocolFeeDisplay}
            </Text>
            {protocolFeeUsd && (
              <Text fontSize="2xs" color="text.tertiary" fontWeight="600">
                {protocolFeeUsd}
              </Text>
            )}
          </VStack>
        </HStack>
      )}
    </MinimumReceived>
  );
}
