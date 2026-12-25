import { Box, Button, Flex, HStack, Text, VStack } from "@chakra-ui/react";
import { AddIcon } from "@chakra-ui/icons";
import PortfolioChart from "@/components/PortfolioChart";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { ShareMap } from "./TokenDistribution";

const shares = [
  { symbol: "ETH", valueUsd: 8400 },
  { symbol: "USDC", valueUsd: 4200 },
  { symbol: "WBTC", valueUsd: 2900 },
  { symbol: "LINK", valueUsd: 1800 },
  { symbol: "USDT", valueUsd: 1200 },
  { symbol: "Other", valueUsd: 900 },
];
const total = shares.reduce((sum, s) => sum + s.valueUsd, 0);
const history = [14400, 15200, 14800, 16100, 16500, 15900, 16600, 18100, 17500, 17800, 19000, total].map(
  (totalValueUsd, i) => ({ totalValueUsd, timestamp: Date.UTC(2026, 0, i + 1) }),
);

export function BundlePreview({ children }: { children: React.ReactNode }) {
  return (
    <Box position="relative" overflow="hidden">
      <VStack
        align="stretch"
        spacing={3}
        aria-hidden
        pointerEvents="none"
        userSelect="none"
        opacity={0.52}
        filter="blur(3px)"
      >
        <Text color="fg.secondary" fontSize="sm">
          Portfolio balance
        </Text>
        <Text fontSize="3xl" fontWeight="bold">
          {formatUsd(total)}
        </Text>
        <PortfolioChart address="example" snapshots={history} />
        <Text fontSize="sm" fontWeight="600">
          Token distribution
        </Text>
        <ShareMap shares={shares} total={total} />
        <HStack justify="space-around" fontWeight="600">
          <Text>Tokens</Text>
          <Text>Positions</Text>
        </HStack>
        {shares.slice(0, 4).map((s) => (
          <Flex key={s.symbol} justify="space-between" bg="surface.raised" rounded="md" p={3}>
            <Text>{s.symbol}</Text>
            <Text>{formatUsd(s.valueUsd)}</Text>
          </Flex>
        ))}
      </VStack>
      <VStack
        position="absolute"
        top="clamp(235px, 32vh, 45%)"
        left="50%"
        transform="translate(-50%, -50%)"
        bg="surface.raised"
        borderWidth="1px"
        borderColor="border.default"
        rounded="xl"
        boxShadow="lg"
        p={5}
        spacing={4}
        w="min(320px, 92%)"
      >
        {children}
      </VStack>
    </Box>
  );
}

export function EmptyBundle({ onCreate }: { onCreate: () => void }) {
  return (
    <BundlePreview>
      <Text textAlign="center" fontWeight={600}>
        Track multiple accounts together
      </Text>
      <Button variant="brand" w="full" leftIcon={<AddIcon />} onClick={onCreate}>
        Create bundle
      </Button>
    </BundlePreview>
  );
}
