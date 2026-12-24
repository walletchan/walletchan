"use client";

import { Box, Flex, IconButton, Grid, Skeleton, Text } from "@chakra-ui/react";
import { RefreshCw } from "lucide-react";
import { formatEther } from "viem";
import type { VaultData } from "../../contexts/VaultDataContext";

interface VaultStatsProps {
  data: VaultData | null;
  loading: boolean;
  onRefresh: () => void;
}

function formatAmount(raw: string) {
  const amount = Number(formatEther(BigInt(raw)));
  return amount > 0 && amount < 0.000001
    ? amount.toExponential(2)
    : amount.toLocaleString(undefined, { maximumFractionDigits: 6 });
}

export default function VaultStats({ data, loading, onRefresh }: VaultStatsProps) {
  const snapshot = data?.snapshot;
  return (
    <Box mb={4} p={4} bg="gray.50" border="2px solid" borderColor="bauhaus.border">
      <Flex align="center" gap={2} wrap="wrap" mb={2}>
        <Text
          fontSize="xs"
          fontWeight="bold"
          textTransform="uppercase"
          letterSpacing="wide"
          mr="auto"
        >
          Base vault · Updated hourly
        </Text>
        {snapshot && (
          <Text fontSize="xs" color="gray.600">
            {new Date(snapshot.timestamp * 1000).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
              timeZoneName: "short",
            })}
          </Text>
        )}
        <IconButton
          aria-label="Refresh vault metrics"
          icon={<RefreshCw size={14} />}
          size="xs"
          variant="ghost"
          onClick={onRefresh}
          isDisabled={loading}
        />
      </Flex>
      {loading ? (
        <Skeleton h="60px" />
      ) : !data || !snapshot ? (
        <Text fontSize="sm" color="gray.600">
          Vault metrics are temporarily unavailable.
        </Text>
      ) : (
        <Grid
          templateColumns={{ base: "repeat(2, minmax(0, 1fr))", xl: "1.25fr 1.12fr 1fr 1fr" }}
          gap={4}
        >
          <Box gridColumn={{ base: "span 2", sm: "span 1" }}>
            <Text fontSize="xs" color="gray.600">
              Net APY (7d)
            </Text>
            <Text fontWeight="black" fontSize="xl">
              {snapshot.wethPriced ? data.totalApy.toFixed(2) + "%" : "—"}
            </Text>
            <Text fontSize="xs" fontWeight="bold">
              <Box as="span" whiteSpace="nowrap">
                WCHAN {data.wchanApy.toFixed(2)}%
              </Box>
              {" · "}
              <Box as="span" whiteSpace="nowrap">
                WETH {snapshot.wethPriced ? data.wethApy.toFixed(2) + "%" : "—"}
              </Box>
            </Text>
          </Box>
          <Box gridColumn={{ base: "span 2", sm: "span 1" }}>
            <Text fontSize="xs" color="gray.600">
              Total value locked
            </Text>
            <Text fontWeight="black" fontSize="xl">
              {snapshot.tvlPriced
                ? data.tvlUsd.toLocaleString("en-US", { style: "currency", currency: "USD" })
                : "—"}
            </Text>
            <Text fontSize="xs">
              {Number(formatEther(BigInt(data.totalStaked))).toLocaleString(undefined, {
                maximumFractionDigits: 2,
              })}{" "}
              WCHAN
            </Text>
          </Box>
          <Box>
            <Text fontSize="xs" color="gray.600">
              WCHAN per share
            </Text>
            <Text fontWeight="black" fontSize="xl">
              {formatAmount(data.sharePrice)}
            </Text>
          </Box>
          <Box>
            <Text fontSize="xs" color="gray.600">
              WETH per share (7d)
            </Text>
            <Text fontWeight="black" fontSize="xl">
              {formatAmount(snapshot.wethPerShare)}
            </Text>
          </Box>
        </Grid>
      )}
    </Box>
  );
}
