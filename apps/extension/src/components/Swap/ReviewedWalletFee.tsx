import { HStack, Text } from "@chakra-ui/react";

export function ZeroSwapFee() {
  return <Text fontSize="2xs" fontWeight="600" color="accent.highlight" textAlign="right" mb={1}>
    ✨ 0% swap fee
  </Text>;
}

export function ReviewedWalletFee({ rate, fallback }: { rate: string; fallback?: boolean }) {
  const warning = fallback && Number(rate) > 0;
  return (
    <HStack px={3} pb={2} justify="space-between" fontSize="xs" fontWeight="600" color="fg.secondary">
      <Text>Wallet fee</Text>
      <Text textAlign="right" color={warning ? "status.warning.emphasis" : undefined}>
        {warning && "Rank unavailable · Rookie "}
        {rate}%
      </Text>
    </HStack>
  );
}
