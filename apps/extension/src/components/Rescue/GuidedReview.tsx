import { ArrowDownIcon, WarningIcon } from "@chakra-ui/icons";
import { Box, Center, HStack, IconButton, Text, Tooltip, VStack } from "@chakra-ui/react";
import type { NetworkQuote } from "./useGuidedQuotes";
import { ListSurface } from "@/components/ui";
import { getChainConfig } from "@/constants/chainRegistry";
import ChainIcon from "../ChainIcon";
import { TrashIcon } from "../Settings/icons";
import { RescueAssets } from "./RescueAssets";
import { Identity } from "./Result";
import { RouteWarning } from "./Route";
import type { PickedAsset } from "./inventoryScan";

export function GuidedReview({ rows, chosen, source, recipient, busy, onRemove }: {
  busy: boolean;
  onRemove: (chainId: number) => void;
  rows: NetworkQuote[];
  chosen: PickedAsset[];
  source: string;
  recipient: string;
}) {
  const grouped = rows.length > 1;
  return (
    <>
      <ListSurface as="div" role="group" aria-label="Rescue accounts">
        <Box px={3} pt={3} pb={4}>
          <Identity label="From" compromised address={source} chainId={rows[0]?.chainId} />
        </Box>
        <Box position="relative" borderTopWidth="1px" borderColor="border.subtle" px={3} pt={4} pb={3}>
          <Center
            position="absolute" top={0} left="50%" transform="translate(-50%, -50%)"
            boxSize="24px" rounded="full" bg="accent.highlight" color="accentFg.highlight"
          >
            <ArrowDownIcon aria-hidden />
          </Center>
          <Identity label="Recipient" address={recipient} chainId={rows[0]?.chainId} />
        </Box>
      </ListSurface>
      {grouped && (
        <Text as="h2" fontWeight="700">{rows.length} transactions</Text>
      )}
      {rows.map(({ chainId, relay, review, error }) => {
        const name = getChainConfig(chainId).name;
        return (
          <VStack key={chainId} align="stretch" spacing={2} as="section">
            <HStack minH="24px" fontSize="sm" fontWeight="600" color="fg.secondary">
              {!grouped && <Text as="h2" flex={1}>Assets</Text>}
              <HStack spacing={1.5} minW={0} flex={grouped ? 1 : undefined}>
                <ChainIcon chainId={chainId} size="18px" withChip />
                <Text as={grouped ? "h3" : "span"}>{name}</Text>
                {error && (
                  <Tooltip
                    label={error} placement={grouped ? "right" : "left"}
                    fontSize="xs" maxW="min(260px, 50vw)" openDelay={150}
                  >
                    <Center
                      as="button" type="button" aria-label={name + " error details"}
                      boxSize="24px" flexShrink={0} rounded="sm" cursor="help"
                      color="status.error.emphasis" _focusVisible={{ boxShadow: "outline" }}
                    >
                      <WarningIcon boxSize="14px" aria-hidden />
                    </Center>
                  </Tooltip>
                )}
              </HStack>
              {grouped && review?.contractRecipient && (
                <Text fontSize="xs" textAlign="right" color="status.warning.emphasis">Contract recipient</Text>
              )}
              <IconButton
                aria-label={"Remove " + name + " transaction"}
                icon={<TrashIcon boxSize="16px" />}
                variant="ghost" size="sm" boxSize="32px" minW="32px" my={-1} flexShrink={0}
                color="text.tertiary" _hover={{ color: "chart.negative", bg: "status.error.bg" }}
                isDisabled={busy}
                onClick={(event) => { if (event.detail < 2) onRemove(chainId); }}
              />
            </HStack>
            <ListSurface as="div">
              <RescueAssets chainId={chainId} review={review} chosen={chosen} />
              <RouteWarning relay={relay} />
            </ListSurface>
          </VStack>
        );
      })}
    </>
  );
}
