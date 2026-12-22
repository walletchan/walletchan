import { Text } from "@chakra-ui/react";
import { ListItemMeta } from "@/components/ui";

interface HoldingValueProps {
  value: string;
  amount: string | null;
  symbol: string;
}

export function HoldingValue({ value, amount, symbol }: HoldingValueProps) {
  const balance = amount === null ? "••••" : `${amount} ${symbol}`;

  return (
    <ListItemMeta flex="0 0 auto" maxW="54%">
      <Text as="span" display="block" color="fg.primary" fontWeight={600} isTruncated title={value}>
        {value}
      </Text>
      <Text as="span" display="block" fontSize="xs" isTruncated title={balance}>
        {balance}
      </Text>
    </ListItemMeta>
  );
}
