import { tokenLogoStyle } from "@/components/shared/tokenLogoStyle";
import { useState } from "react";
import { Box, Collapse, Flex, Image, Text } from "@chakra-ui/react";
import { ChevronDownIcon } from "@chakra-ui/icons";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import ChainIcon from "@/components/ChainIcon";
import {
  ListItemContent,
  ListItemMedia,
  ListItemTitle,
} from "@/components/ui";
import { playInteractionSound } from "@/sounds/soundManager";
import { getPortfolioTokenBalance } from "./transforms";
import type { AssetRowPresentationProps } from "./types";
import { HoldingValue } from "./HoldingValue";
import { TokenRow } from "./TokenRow";

interface AggregatedAssetRowProps extends AssetRowPresentationProps {
  symbol: "ETH" | "USDC" | "USDT";
  tokens: PortfolioToken[];
}

export function AggregatedAssetRow({
  symbol,
  tokens,
  customTokenKeys,
  networksInfo,
  onTokenClick,
  onSwapClick,
  onEditToken,
  onHideToken,
  resolveLogo,
  hideValue,
  formatUsd,
}: AggregatedAssetRowProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const totalBalance = tokens.reduce(
    (sum, token) => sum + getPortfolioTokenBalance(token),
    0,
  );
  const totalValueUsd = tokens.reduce((sum, token) => sum + token.valueUsd, 0);
  const logoUrl = tokens.find((token) => token.logoUrl)?.logoUrl;
  const sortedTokens = [...tokens].sort((a, b) => b.valueUsd - a.valueUsd);
  const chainIds = [...new Set(sortedTokens.map((token) => token.chainId))];
  const previewChainIds = chainIds.slice(0, 3);
  const remainingChains = chainIds.length - previewChainIds.length;
  const chainCount = `${chainIds.length} ${chainIds.length === 1 ? "chain" : "chains"}`;

  return (
    <Box
      as="li"
      listStyleType="none"
      borderBottomWidth="1px"
      borderBottomColor="border.subtle"
    >
      <Flex
        as="button"
        type="button"
        data-group=""
        aria-expanded={isExpanded}
        aria-label={`${isExpanded ? "Collapse" : "Expand"} ${symbol} balances across chains`}
        aria-description={chainCount}
        w="full"
        minH="56px"
        px={4}
        py={3}
        gap={3}
        align="center"
        textAlign="start"
        color="fg.primary"
        bg="transparent"
        border={0}
        cursor="pointer"
        transitionProperty="background-color, box-shadow"
        transitionDuration="fast"
        _hover={{ bg: "surface.raisedHover" }}
        _active={{ bg: "surface.sunken" }}
        _focus={{ outline: "none" }}
        _focusVisible={{
          boxShadow: "inset 0 0 0 2px var(--chakra-colors-border-focus)",
        }}
        onMouseEnter={() => void playInteractionSound("portfolioTokenHover")}
        onClick={() => setIsExpanded((expanded) => !expanded)}
      >
        <ListItemMedia>
          <Flex
            boxSize="28px"
            align="center"
            justify="center"
            overflow="hidden"
            bg="surface.sunken"
            borderRadius="full"
          >
            {logoUrl ? (
              <Image
                src={resolveLogo(logoUrl)}
                alt=""
                boxSize="28px"
                sx={tokenLogoStyle}
              />
            ) : (
              <Text fontSize="2xs" fontWeight={700} color="fg.secondary">
                {symbol}
              </Text>
            )}
          </Flex>
        </ListItemMedia>
        <ListItemContent>
          <Flex align="center" gap={1}>
            <ListItemTitle>{symbol}</ListItemTitle>
            <ChevronDownIcon
              boxSize="16px"
              color="fg.secondary"
              opacity={isExpanded ? 1 : 0}
              _groupHover={{ opacity: 1 }}
              transform={isExpanded ? "rotate(180deg)" : undefined}
              transitionProperty="opacity, transform"
              transitionDuration="fast"
            />
          </Flex>
          <Flex align="center" gap={2} h="16px" sx={{ containerType: "inline-size" }}>
            <Text as="span" fontSize="xs" color="fg.secondary" whiteSpace="nowrap">
              {chainCount}
            </Text>
            {!isExpanded && (
              <Flex
                aria-hidden
                align="center"
                flexShrink={0}
                sx={{ "@container (max-width: 108px)": { display: "none" } }}
              >
                {previewChainIds.map((chainId, index) => (
                  <Box
                    key={chainId}
                    position="relative"
                    ml={index ? "-5px" : 0}
                    borderRadius="full"
                    borderWidth="1px"
                    borderColor="surface.raised"
                    bg="surface.raised"
                    sx={{
                      maskImage: remainingChains > 0 && index === previewChainIds.length - 1
                        ? "radial-gradient(circle at calc(100% + 4px) center, transparent 7.5px, black 8px)"
                        : undefined,
                    }}
                    _groupHover={{
                      borderColor: "surface.raisedHover",
                      bg: "surface.raisedHover",
                    }}
                  >
                    <ChainIcon chainId={chainId} size="14px" withChip />
                  </Box>
                ))}
                {remainingChains > 0 && (
                  <Text
                    as="span"
                    ml="-2px"
                    color="fg.secondary"
                    fontSize="11px"
                    fontWeight={500}
                    lineHeight="1"
                  >
                    +{remainingChains}
                  </Text>
                )}
              </Flex>
            )}
          </Flex>
        </ListItemContent>
        <HoldingValue
          value={formatUsd(totalValueUsd)}
          amount={hideValue ? null : totalBalance.toLocaleString("en-US", {
            maximumFractionDigits: 8,
          })}
          symbol={symbol}
        />
      </Flex>
      <Collapse in={isExpanded} animateOpacity>
        {isExpanded && (
          <Box
            as="ul"
            role="list"
            w="full"
            m={0}
            p={0}
            overflow="hidden"
            listStyleType="none"
            bg="surface.raisedHover"
            borderRadius={0}
            sx={{
              "& > li:first-of-type > *": { borderTopRadius: 0 },
              "& > li:last-of-type > *": { borderBottomRadius: 0 },
            }}
          >
            {sortedTokens.map((token) => (
              <TokenRow
                key={`${symbol.toLowerCase()}-chain-${token.chainId}`}
                token={token}
                customTokenKeys={customTokenKeys}
                networksInfo={networksInfo}
                onTokenClick={onTokenClick}
                onSwapClick={onSwapClick}
                onEditToken={onEditToken}
                onHideToken={onHideToken}
                resolveLogo={resolveLogo}
                hideValue={hideValue}
                formatUsd={formatUsd}
                displayMode="chainBreakdown"
              />
            ))}
          </Box>
        )}
      </Collapse>
    </Box>
  );
}
