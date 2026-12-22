import { ChevronDownIcon } from "@chakra-ui/icons";
import { Box, Button, HStack, Text, VStack } from "@chakra-ui/react";
import type { ReactNode, RefObject } from "react";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import ChainIcon from "@/components/ChainIcon";
import TokenLogo from "@/components/TokenLogo";
import { getChainConfig } from "@/constants/chainConfig";
import { useNetworks } from "@/contexts/NetworksContext";
import { getChainEnvironmentLabel } from "@/lib/chainIcons";
import { getResolvedChainById } from "@/lib/chains";
import { useTheme } from "@/theme";

interface AssetSelectorProps {
  token: Pick<PortfolioToken, "symbol" | "logoUrl"> | null;
  chainId: number;
  chainName?: string;
  onOpenTokenPicker: () => void;
  onOpenChainPicker: () => void;
  triggerRef?: RefObject<HTMLButtonElement>;
  isOpen?: boolean;
  children?: ReactNode;
}

/** Token and network controls with optional amount and balance details. */
export function AssetSelector({
  token,
  chainId,
  chainName: providedName,
  onOpenTokenPicker,
  onOpenChainPicker,
  triggerRef,
  isOpen,
  children,
}: AssetSelectorProps) {
  const { tokens } = useTheme();
  const { networksInfo } = useNetworks();
  const chainName = providedName ?? getResolvedChainById(chainId, networksInfo)?.name
    ?? getChainConfig(chainId).name;
  const chainEnvironmentLabel = getChainEnvironmentLabel(chainId, chainName);
  const triggerChainLabel = chainEnvironmentLabel
    ? chainName.replace(/\s+testnet$/i, "").trim() || chainName
    : chainName;
  const networkLabel = chainEnvironmentLabel ? `${triggerChainLabel} testnet` : chainName;

  return (
    <Box
      bg="surface.raised"
      border={tokens.borders.thin}
      borderColor="border.default"
      borderRadius="md"
      minW={0}
      sx={children ? {
        "@media (max-height: 590px)": { "--asset-row-height": "44px" },
      } : undefined}
    >
      <HStack spacing={0}>
        <Button
          ref={triggerRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-label={token?.symbol}
          variant="ghost"
          title={token?.symbol}
          flex="1 1 0"
          justifyContent="flex-start"
          alignSelf="stretch"
          h="auto"
          minW={0}
          px={3}
          borderRightRadius={0}
          _hover={{ bg: "surface.raisedHover" }}
          onClick={onOpenTokenPicker}
        >
          <HStack minW={0} spacing={2}>
            {token && <TokenLogo symbol={token.symbol} logoUrl={token.logoUrl} size="26px" />}
            <Text minW={0} fontWeight="600" fontSize={token ? "md" : "sm"} noOfLines={1}>
              {token?.symbol || "Select token"}
            </Text>
            <ChevronDownIcon flexShrink={0} color="fg.muted" />
          </HStack>
        </Button>
        <Box w="1px" h="24px" bg="border.default" flexShrink={0} />
        <Button
          type="button"
          variant="ghost"
          aria-label={`Change network, currently ${networkLabel}`}
          title={networkLabel}
          onClick={onOpenChainPicker}
          minH="var(--asset-row-height, 52px)"
          h="auto"
          py={2}
          px={3}
          minW={0}
          maxW="55%"
          borderLeftRadius={0}
          _hover={{ bg: "surface.raisedHover" }}
        >
          <HStack spacing={1.5} minW={0} maxW="full">
            <ChainIcon chainId={chainId} chainName={chainName} size="18px" withChip />
            <VStack spacing={0.5} align="start" minW={0}>
              <Text
                maxW="full"
                fontSize="sm"
                fontWeight="600"
                lineHeight="shorter"
                color="fg.primary"
                whiteSpace="normal"
                textAlign="left"
                noOfLines={2}
              >
                {triggerChainLabel}
              </Text>
              {chainEnvironmentLabel && (
                <Text
                  fontSize="8px"
                  fontWeight="700"
                  letterSpacing="0.08em"
                  px={1.5}
                  py={0.5}
                  bg="accent.highlight"
                  color="accentFg.highlight"
                  border="1px solid"
                  borderColor="border.default"
                  borderRadius={tokens.radii.badge}
                  lineHeight="1"
                  flexShrink={0}
                >
                  {chainEnvironmentLabel}
                </Text>
              )}
            </VStack>
            <ChevronDownIcon flexShrink={0} color="fg.muted" />
          </HStack>
        </Button>
      </HStack>
      {children && (
        <Box mx={3} borderTop="1px solid" borderColor="border.subtle">
          {children}
        </Box>
      )}
    </Box>
  );
}
