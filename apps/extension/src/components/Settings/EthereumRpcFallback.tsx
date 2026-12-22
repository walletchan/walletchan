import { Box, HStack, Switch, Text } from "@chakra-ui/react";
import { ETHEREUM_BACKUP_RPC } from "@/constants/externalUrls";

export function EthereumRpcFallback({ enabled, disabled, onChange }: {
  enabled: boolean;
  disabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <Box>
      <HStack justify="space-between">
        <Text as="label" htmlFor="ethereum-rpc-fallback" fontSize="sm" fontWeight="medium">Automatic RPC fallback</Text>
        <Switch id="ethereum-rpc-fallback" size="sm" isChecked={enabled} isDisabled={disabled}
          onChange={event => onChange(event.target.checked)} />
      </HStack>
      <Text mt={1} fontSize="2xs" color="fg.secondary">
        {enabled
          ? `Retry reads on ${new URL(ETHEREUM_BACKUP_RPC).hostname} if PublicNode fails.`
          : "PublicNode only."}
      </Text>
    </Box>
  );
}
