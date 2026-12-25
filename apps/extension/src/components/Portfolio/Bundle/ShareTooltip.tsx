import { Box, Flex, Text } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { useCursorTooltip } from "./useCursorTooltip";
import { formatUsd } from "@/lib/currencyFormatUtils";
import type { Share } from "./distribution";

export type OwnerIdentity = (address: string) => ReactNode;

function WalletValue({ value, total }: { value: number; total: number }) {
  const percent = (value / total) * 100;
  return (
    <Box textAlign="right" flexShrink={0}>
      <Text fontSize="sm" fontWeight={600}>
        {formatUsd(value)}
      </Text>
      <Text fontSize="xs" color="fg.secondary">
        {percent.toFixed(percent < 1 ? 2 : 0)}%
      </Text>
    </Box>
  );
}

export function useShareTooltip(shares: Share[], total: number, ownerIdentity?: OwnerIdentity) {
  const { item: share, bind, renderTooltip } = useCursorTooltip(shares, !!ownerIdentity);
  const wallets = share?.wallets ?? [];
  const limit = share ? Math.max(1, Math.floor((window.innerHeight - 158) / 52)) : 0;
  const rest = wallets.slice(limit);
  const tooltip =
    share &&
    ownerIdentity &&
    renderTooltip(
      <Box p={4}>
        <Flex align="center" justify="space-between" gap={2} fontSize="sm">
          <Text fontWeight={600} isTruncated>
            {share.symbol}
          </Text>
          <Text color="fg.secondary">{((share.valueUsd / total) * 100).toFixed(2)}%</Text>
        </Flex>
        <Text fontSize="2xl" fontWeight={700} mb={2}>
          {formatUsd(share.valueUsd)}
        </Text>
        {wallets.slice(0, limit).map((wallet) => (
          <Flex
            key={wallet.address}
            align="center"
            gap={2}
            minH="50px"
            borderTopWidth="1px"
            borderColor="border.subtle"
          >
            {ownerIdentity(wallet.address)}
            <WalletValue value={wallet.valueUsd} total={share.valueUsd} />
          </Flex>
        ))}
        {rest.length > 0 && (
          <Flex justify="space-between" fontSize="sm">
            <Text>+{rest.length} more</Text>
            <WalletValue value={rest.reduce((sum, w) => sum + w.valueUsd, 0)} total={share.valueUsd} />
          </Flex>
        )}
      </Box>,
    );
  return { bind, tooltip };
}
