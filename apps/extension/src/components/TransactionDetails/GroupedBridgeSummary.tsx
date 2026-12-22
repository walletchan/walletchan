import { Box, HStack, Link, Text } from "@chakra-ui/react";
import { CheckIcon, ExternalLinkIcon, RepeatIcon, TimeIcon, WarningIcon } from "@chakra-ui/icons";
import type { BridgeMeta } from "@/chrome/history/types";
import ChainIcon from "@/components/ChainIcon";
import { ListSurface } from "@/components/ui";

export function GroupedBridgeSummary({ bridge, source, destination, statuses }: {
  bridge: BridgeMeta;
  source: string;
  destination: string;
  statuses: readonly string[];
}) {
  return (
    <ListSurface as="div">
      <HStack px={3} py={3}>
        <ChainIcon chainId={bridge.destinationChainId} chainName={bridge.destinationChainName} withChip />
        <Text fontSize="sm" fontWeight="600" overflowWrap="anywhere">Deliveries on {bridge.destinationChainName}</Text>
      </HStack>
      {bridge.routes?.map(route => {
        const hash = route.refundTxHash ?? route.destinationTxHash;
        const explorer = route.refundTxHash ? source : destination;
        const code = route.bungeeStatusCode ?? 0;
        const label = statuses[code] ?? "Unknown";
        const delivered = code === 3 || code === 4;
        const StatusIcon = delivered ? CheckIcon : code === 7 ? RepeatIcon : code >= 5 ? WarningIcon : TimeIcon;
        const status = (
          <HStack as="span" spacing={1.5} fontSize="xs" fontWeight="600"
            color={delivered ? "status.success.emphasis" : code >= 5 ? "status.warning.emphasis" : "fg.secondary"}>
            <StatusIcon aria-hidden boxSize={3} />
            <Text as="span">{label}</Text>
          </HStack>
        );
        return (
          <HStack key={route.requestHash} justify="space-between" fontSize="sm" px={3} py={2.5}
            borderTopWidth="1px" borderColor="border.subtle">
            <Box minW={0} overflowWrap="anywhere">
              <Text fontWeight="700">{route.symbol}</Text>
              <Text fontSize="xs" color="fg.secondary">{route.routeName}</Text>
            </Box>
            {hash && explorer && /^0x[0-9a-f]{64}$/i.test(hash)
              ? <Link href={explorer + "/tx/" + hash} isExternal display="inline-flex" alignItems="center" gap={2}
                  minH="32px" aria-label={route.symbol + " · " + label + " · View transaction"}>
                  {status}<ExternalLinkIcon color="fg.secondary" />
                </Link>
              : status}
          </HStack>
        );
      })}
    </ListSurface>
  );
}
