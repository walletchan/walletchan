import { ArrowForwardIcon } from "@chakra-ui/icons";
import { Grid, HStack, Text } from "@chakra-ui/react";
import { NATIVE_TOKEN_ADDRESS } from "@/chrome/swapApi";
import TokenLogo from "@/components/TokenLogo";
import { formatTokenAmount, formatTokenAmountFromBase } from "@/lib/tokenFormatUtils";
import type { Leg, Output } from "./model";

export function SwapCallSummary({ leg, output }: { leg: Leg; output: Output }) {
  const { token, amount, quote } = leg;
  if (!quote) return null;
  const grouped = { thousandsSeparator: true };
  return (
    <Grid templateColumns="minmax(0, 1fr) auto minmax(0, 1fr)" alignItems="center"
      gap={2} px={3} pb={3} fontSize="xs" fontWeight="600" overflowWrap="anywhere"
      sx={{ fontVariantNumeric: "tabular-nums" }}>
      <HStack spacing={1.5} minW={0}>
        <TokenLogo symbol={token.symbol} logoUrl={token.logoUrl} alt="" fontSize="6px"
          nativeChainId={token.contractAddress === "native" ? token.chainId : undefined} />
        <Text>{formatTokenAmount(amount, grouped)} <Text as="span" color="fg.secondary">{token.symbol}</Text></Text>
      </HStack>
      <ArrowForwardIcon color="fg.muted" boxSize={4} aria-label="to" />
      <HStack spacing={1.5} minW={0} justify="end">
        <TokenLogo symbol={output.info.symbol} logoUrl={output.logo} alt="" fontSize="6px"
          nativeChainId={output.address.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase() ? output.chainId : undefined} />
        <Text>{formatTokenAmountFromBase(quote.buyAmount, output.info.decimals, grouped)}{" "}
          <Text as="span" color="fg.secondary">{output.info.symbol}</Text>
        </Text>
      </HStack>
    </Grid>
  );
}
