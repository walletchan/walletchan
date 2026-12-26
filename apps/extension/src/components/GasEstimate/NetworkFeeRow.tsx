import type { ReactNode } from "react";
import { HStack, Text } from "@chakra-ui/react";
import { getChainConfig } from "@/constants/chainRegistry";
import ChainIcon from "../ChainIcon";

export function NetworkFeeRow({ chainId, children }: { chainId: number; children: ReactNode }) {
  const name = getChainConfig(chainId).name;
  return (
    <HStack minH="44px" px={{ base: 2, sm: 3 }} spacing={{ base: 1, sm: 1.5 }}
      sx={{ "@media (max-width: 339px)": { px: 1.5 } }}
      _notFirst={{ borderTopWidth: "1px", borderColor: "border.subtle" }}>
      <ChainIcon chainId={chainId} size="16px" withChip />
      <Text fontSize="xs" fontWeight="600" maxW="28%" title={name} isTruncated>{name}</Text>
      {children}
    </HStack>
  );
}
