import { useState } from "react";
import { Box, Button, HStack, Text } from "@chakra-ui/react";
import type { Account } from "@/chrome/types";
import DappConnectionAccountSelector from "./DappConnectionAccountSelector";

export function DappAccountStatus({
  connected,
  siteLabel,
  accounts,
  selected,
  save,
  chainId,
  disconnect,
  isDisconnecting,
}: {
  connected: boolean;
  siteLabel: string;
  accounts: Account[];
  selected: Account[];
  save: (ids: string[]) => Promise<void>;
  chainId?: number;
  disconnect: () => Promise<void>;
  isDisconnecting: boolean;
}) {
  const [isDisconnectHovered, setIsDisconnectHovered] = useState(false);
  return (
    <HStack spacing={0}>
      {connected || selected.length > 0 ? (
        <Button
          variant="ghost"
          size="xs"
          w="auto"
          h="28px"
          flexShrink={0}
          px={1}
          ml={-1}
          my={-1}
          borderRadius="md"
          justifyContent="flex-start"
          color={isDisconnectHovered ? "chart.negative" : "fg.secondary"}
          aria-label={`Disconnect ${siteLabel}`}
          isLoading={isDisconnecting}
          spinnerPlacement="start"
          onMouseEnter={() => setIsDisconnectHovered(true)}
          onMouseLeave={() => setIsDisconnectHovered(false)}
          onFocus={() => setIsDisconnectHovered(true)}
          onBlur={() => setIsDisconnectHovered(false)}
          onClick={() => void disconnect()}
        >
          <HStack spacing={1.5}>
            <Box
              boxSize="6px"
              borderRadius="full"
              bg={isDisconnectHovered ? "chart.negative" : connected ? "status.success.fg" : "fg.muted"}
            />
            <Text fontSize="xs" fontWeight="500">
              {isDisconnectHovered ? "Disconnect?" : connected ? "Connected" : "Not connected"}
            </Text>
          </HStack>
        </Button>
      ) : (
        <HStack spacing={1.5} flexShrink={0} mr={1}>
          <Box boxSize="6px" borderRadius="full" bg="fg.muted" />
          <Text color="fg.secondary" fontSize="xs" fontWeight="500">
            Not connected
          </Text>
        </HStack>
      )}
      <DappConnectionAccountSelector
        gear
        accounts={accounts}
        selected={selected}
        onSave={save}
        onEmpty={disconnect}
        chainId={chainId}
      />
    </HStack>
  );
}
