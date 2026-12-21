import type React from "react";
import {
  HStack,
  useClipboard,
  Icon,
  IconButton,
  Text,
} from "@chakra-ui/react";
import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
} from "@chakra-ui/icons";

import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";

export function SwapArrowIcon(props: React.ComponentProps<typeof Icon>) {
  return (
    <Icon viewBox="0 0 24 24" {...props}>
      <path
        fill="currentColor"
        d="M16 17.01V10h-2v7.01h-3L15 21l4-3.99h-3zM9 3L5 6.99h3V14h2V6.99h3L9 3z"
      />
    </Icon>
  );
}

export function TokenAddressRow({
  address,
  chainId,
}: {
  address: string;
  chainId: number;
}) {
  const { networksInfo } = useNetworks();
  const explorer = getResolvedChainById(chainId, networksInfo)?.explorer;
  const { hasCopied: copied, onCopy } = useClipboard(address, 2000);
  return (
    <HStack spacing={1}>
      <Text fontSize="xs" color="fg.primary" fontFamily="mono" overflowWrap="anywhere">
        {address}
      </Text>
      <IconButton
        aria-label="Copy address"
        icon={
          copied ? <CheckIcon boxSize="14px" /> : <CopyIcon boxSize="14px" />
        }
        size="xs"
        variant="ghost"
        minW="28px"
        h="32px"
        color={copied ? "accent.highlight" : "fg.secondary"}
        onClick={onCopy}
        _hover={{ color: "accent.secondary", bg: "surface.sunken" }}
      />
      {explorer && (
        <IconButton
          aria-label="View on explorer"
          icon={<ExternalLinkIcon boxSize="14px" />}
          size="xs"
          variant="ghost"
          minW="28px"
          h="32px"
          color="fg.secondary"
          onClick={() =>
            chrome.tabs.create({ url: `${explorer}/token/${address}` })
          }
          _hover={{ color: "accent.secondary", bg: "surface.sunken" }}
        />
      )}
    </HStack>
  );
}
