import { InfoOutlineIcon } from "@chakra-ui/icons";
import { Box, Button, Flex, HStack, Skeleton, Text, Tooltip } from "@chakra-ui/react";
import { formatUnits } from "viem";
import { useNativePriceUsd } from "../SafeBunker/useNativePriceUsd";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { STAKING_CHAIN_ID } from "./constants";
import { formatStakingAmount } from "./model/stakingFormatting";
import type { StakingState } from "./types";

function RewardValue({ wei }: { wei: bigint }) {
  const price = useNativePriceUsd(STAKING_CHAIN_ID);
  if (!price) return null;
  return (
    <Text fontSize="xs" color="fg.secondary">
      {formatUsd(Number(formatUnits(wei, 18)) * price)}
    </Text>
  );
}

export function StakingBalanceSummary({
  state,
  loading,
  claiming,
  claimDisabled,
  onClaim,
}: {
  state: StakingState | null;
  loading: boolean;
  claiming: boolean;
  claimDisabled?: boolean;
  onClaim: () => void;
}) {
  const earned = state?.earnedWeth ?? 0n;
  return (
    <HStack px={3} py={2.5} justify="space-between" bg="surface.raised"
      border="1px solid" borderColor="border.default" borderRadius="lg">
      <Box minW={0}>
        <HStack spacing={1} color="fg.secondary">
          <Text fontSize="xs" fontWeight="600">Claimable</Text>
          <Tooltip label="Rewards shared from WCHAN trading fees" placement="top" openDelay={180} maxW="calc(100vw - 24px)">
            <Flex as="span" tabIndex={0} aria-label="About claimable rewards" role="img"
              align="center" justify="center" boxSize="13px" cursor="help" _hover={{ color: "fg.primary" }}>
              <InfoOutlineIcon boxSize="10px" aria-hidden />
            </Flex>
          </Tooltip>
        </HStack>
        <Skeleton isLoaded={!loading} borderRadius="md">
          <Flex align="baseline" columnGap={2} wrap="wrap">
            <Text fontFamily="mono" fontSize="sm" fontWeight="700" overflowWrap="anywhere">
              {state ? `${formatStakingAmount(earned, 6)} WETH` : "—"}
            </Text>
            {earned > 0n && <RewardValue wei={earned} />}
          </Flex>
        </Skeleton>
      </Box>
      <Button size="sm" variant="secondary" minW="72px" onClick={onClaim}
        isLoading={claiming} loadingText="Claim" isDisabled={claimDisabled || earned === 0n || claiming}>
        Claim
      </Button>
    </HStack>
  );
}
