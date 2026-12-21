import { Box, Center, HStack, IconButton, Text } from "@chakra-ui/react";
import { CloseIcon } from "@chakra-ui/icons";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import ChainIcon from "@/components/ChainIcon";
import TokenLogo from "@/components/TokenLogo";

export type RowToken = Pick<PortfolioToken, "symbol" | "chainId" | "contractAddress" | "logoUrl">;

export function AssetRow({ token, network, showContract, wrap, onRemove }: {
  token: RowToken;
  network: string;
  showContract?: boolean;
  wrap?: boolean;
  onRemove?: () => void;
}) {
  const removeLabel = "Remove " + token.symbol + " on " + network;
  return (
    <HStack minW={0} spacing={2.5} flex={1} textAlign="left">
      <Box position="relative" flexShrink={0}>
        <TokenLogo symbol={token.symbol} logoUrl={token.logoUrl} size="30px"
          nativeChainId={token.contractAddress === "native" ? token.chainId : undefined} />
        <Box position="absolute" bottom="-3px" right="-4px" bg="surface.raised" rounded="full">
          <ChainIcon chainId={token.chainId} chainName={network} size="15px" />
        </Box>
        {onRemove && (
          <IconButton aria-label={removeLabel} title={removeLabel} onClick={onRemove}
            position="absolute" top="-10px" left="-10px" variant="unstyled" display="flex"
            boxSize="24px" minW="24px" minH="24px" rounded="full" color="fg.secondary"
            _hover={{ color: "fg.primary" }}
            icon={<Center as="span" boxSize="16px" rounded="full" bg="surface.raised">
              <CloseIcon boxSize={2} />
            </Center>} />
        )}
      </Box>
      <Box minW={0}>
        <Text fontSize="sm" fontWeight="700" isTruncated={!wrap} overflowWrap="anywhere" title={token.contractAddress}>{token.symbol}</Text>
        <Text fontSize="xs" color="fg.secondary" fontWeight="500" isTruncated={!wrap} overflowWrap="anywhere">{network}</Text>
        {showContract && token.contractAddress !== "native" && <Text fontSize="xs" fontFamily="mono" color="fg.secondary" isTruncated title={token.contractAddress}>
          {token.contractAddress.slice(0, 6)}…{token.contractAddress.slice(-4)}
        </Text>}
      </Box>
    </HStack>
  );
}
