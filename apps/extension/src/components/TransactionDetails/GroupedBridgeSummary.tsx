import { Box, HStack, Link, Text, VStack } from "@chakra-ui/react";
import { ExternalLinkIcon } from "@chakra-ui/icons";
import type { BridgeMeta } from "@/chrome/history/types";

export function GroupedBridgeSummary({ bridge, source, destination, statuses }: {
  bridge: BridgeMeta;
  source: string;
  destination: string;
  statuses: readonly string[];
}) {
  return (
    <VStack align="stretch" spacing={2} p={3} bg="surface.raised" borderRadius="lg">
      <Text fontSize="sm" fontWeight="600">Deliveries on {bridge.destinationChainName}</Text>
      {bridge.routes?.map((route) => {
        const hash = route.refundTxHash ?? route.destinationTxHash;
        const explorer = route.refundTxHash ? source : destination;
        const label = statuses[route.bungeeStatusCode ?? 0] ?? "Unknown";
        return (
          <HStack key={route.requestHash} justify="space-between" fontSize="sm">
            <Box minW={0}>
              <Text isTruncated>{route.symbol}</Text>
              <Text fontSize="xs" color="fg.secondary" isTruncated>{route.routeName}</Text>
            </Box>
            {hash && explorer && /^0x[0-9a-f]{64}$/i.test(hash)
              ? <Link href={explorer + "/tx/" + hash} isExternal>{label} <ExternalLinkIcon /></Link>
              : <Text>{label}</Text>}
          </HStack>
        );
      })}
    </VStack>
  );
}
