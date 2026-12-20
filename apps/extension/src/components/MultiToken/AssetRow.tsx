import { Box, HStack, Text } from "@chakra-ui/react";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import ChainIcon from "@/components/ChainIcon";
import TokenLogo from "@/components/TokenLogo";

export function AssetRow({ token, network, showContract }: { token: PortfolioToken; network: string; showContract?: boolean }) {
  return (
    <HStack minW={0} spacing={2.5} flex={1} textAlign="left">
      <Box position="relative" flexShrink={0}>
        <TokenLogo symbol={token.symbol} logoUrl={token.logoUrl} size="30px"
          nativeChainId={token.contractAddress === "native" ? token.chainId : undefined} />
        <Box position="absolute" bottom="-3px" right="-4px" bg="surface.raised" rounded="full">
          <ChainIcon chainId={token.chainId} chainName={network} size="15px" />
        </Box>
      </Box>
      <Box minW={0}>
        <Text fontSize="sm" fontWeight="700" isTruncated title={token.contractAddress}>{token.symbol}</Text>
        <Text fontSize="xs" color="fg.secondary" fontWeight="500" isTruncated>{network}</Text>
        {showContract && token.contractAddress !== "native" && <Text fontSize="xs" fontFamily="mono" color="fg.secondary" isTruncated title={token.contractAddress}>
          {token.contractAddress.slice(0, 6)}…{token.contractAddress.slice(-4)}
        </Text>}
      </Box>
    </HStack>
  );
}
