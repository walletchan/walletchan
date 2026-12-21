import { Flex, HStack, Text, Tooltip } from "@chakra-ui/react";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { formatWithCommas } from "@/lib/convertUtils";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { formatTokenDecimalAmount } from "@/lib/tokenAmountFormat";

export function AdaptiveBalance({ token }: { token: PortfolioToken }) {
  const { balance, balanceFormatted, symbol, priceUsd } = token;
  const exact = formatWithCommas(balance);
  // Match the portfolio, keeping the first significant digits of dust balances.
  const amount = /^0\.0{6}\d+$/.test(balance)
    ? formatTokenDecimalAmount(balance, true)
    : formatWithCommas(balanceFormatted);
  const value = Number(balance) * priceUsd;
  const showExact = amount !== exact;

  return (
    <HStack spacing={3} align="baseline" fontSize="xs" color="fg.secondary">
      <Text flexShrink={0}>Balance</Text>
      <Flex
        flex={1}
        minW={0}
        justify="flex-end"
        wrap="wrap"
        columnGap={1.5}
        textAlign="right"
        sx={{ fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" }}
      >
        <Tooltip
          label={`${exact} ${symbol}`}
          placement="top"
          hasArrow
          openDelay={200}
          isDisabled={!showExact}
        >
          <Text color="fg.primary" fontWeight="600" tabIndex={showExact ? 0 : undefined}>
            {amount} {symbol}
          </Text>
        </Tooltip>
        {priceUsd > 0 && Number.isFinite(value) && (
          <Text>({formatUsd(value)})</Text>
        )}
      </Flex>
    </HStack>
  );
}
