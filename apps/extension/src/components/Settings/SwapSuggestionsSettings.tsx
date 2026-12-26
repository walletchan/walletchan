import { Box, Flex, Spinner, Switch, Text, VStack, useToast } from "@chakra-ui/react";
import ChainIcon from "@/components/ChainIcon";
import { ListItemTitle, ListSurface } from "@/components/ui";
import { getChainConfig } from "@/constants/chainRegistry";
import { useChartSuggestions } from "@/hooks/useChartSuggestions";
import { chartChainIds, chartSites } from "@/lib/chartRoute";
import { SettingsScreenFrame } from "./SettingsScreenFrame";

export function SwapSuggestionsSettings({ onBack }: { onBack: () => void }) {
  const { enabled, toggle } = useChartSuggestions();
  const toast = useToast();

  return (
    <SettingsScreenFrame title="Swap suggestions" onBack={onBack}>
      <VStack spacing={4} align="stretch">
        <ListSurface as="div">
          <Flex px={4} py={3} align="center" justify="space-between">
            <ListItemTitle>Enable</ListItemTitle>
            {enabled === undefined ? <Spinner size="sm" /> : (
              <Switch aria-label="Enable" isChecked={enabled}
                onChange={() => void toggle().catch(() => toast({ status: "error", title: "Couldn’t save preference" }))} />
            )}
          </Flex>
        </ListSurface>
        <Box>
          <Text as="h2" fontSize="sm" fontWeight="semibold" color="fg.secondary" mb={2}>Supported chains</Text>
          <ListSurface aria-label="Supported chains">
            {chartChainIds.map(chainId => {
              const { name } = getChainConfig(chainId);
              return (
                <Flex as="li" key={chainId} px={4} py={2} gap={2} align="center">
                  <ChainIcon chainId={chainId} chainName={name} size="20px" />
                  <Text fontSize="sm" fontWeight="medium">{name}</Text>
                </Flex>
              );
            })}
          </ListSurface>
        </Box>
        <Box>
          <Text as="h2" fontSize="sm" fontWeight="semibold" color="fg.secondary" mb={2}>Supported sites</Text>
          <ListSurface aria-label="Supported sites">
            {Object.entries(chartSites).map(([name, host]) => (
              <Flex as="li" key={host} px={4} py={2} gap={2} align="center" justify="space-between">
                <Text fontSize="sm" fontWeight="medium">{name}</Text>
                <Text fontSize="xs" color="fg.muted">{host}</Text>
              </Flex>
            ))}
          </ListSurface>
        </Box>
      </VStack>
    </SettingsScreenFrame>
  );
}
