import { useMemo, useState } from "react";
import { Box, Flex, Icon, IconButton, Text } from "@chakra-ui/react";
import { ChevronDownIcon, ChevronRightIcon } from "@chakra-ui/icons";
import type { aggregateBundle } from "./model";
import { useShareTooltip, type OwnerIdentity } from "./ShareTooltip";
import { useShareColors } from "./useShareColors";
import { useTileLabels } from "./useTileLabels";
import { tokenShares, type Share } from "./distribution";

const colors = [
  "#185649",
  "#266d59",
  "#277071",
  "#345f82",
  "#595994",
  "#7d537d",
  "#8c5146",
  "#876021",
  "#546e36",
  "#31656b",
  "#565f81",
];

function ZoomIcon({ plus = false }: { plus?: boolean }) {
  return (
    <Icon
      viewBox="0 0 24 24"
      boxSize={5}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
    >
      <circle cx="10" cy="10" r="7" />
      <path d="M15 15l6 6M7 10h6" />
      {plus && <path d="M10 7v6" />}
    </Icon>
  );
}

export function ShareMap({
  shares,
  total,
  offset = 0,
  ownerIdentity,
}: {
  shares: Share[];
  total: number;
  offset?: number;
  ownerIdentity?: OwnerIdentity;
}) {
  const { bind, tooltip } = useShareTooltip(shares, total, ownerIdentity);
  const compact = shares.length <= 2 || (!offset && shares[0]?.valueUsd > total * 0.85);
  const iconColors = useShareColors(shares);
  const { ref, tiles: layout } = useTileLabels(shares, total);
  const tiles = layout.map((tile) => ({
    ...tile,
    color: tile.isWchan ? "accent.highlight" :
      (tile.logoUrl && iconColors.get(tile.logoUrl)) ||
      (tile.symbol === "Other" ? "#525a66" : colors[(tile.index + offset) % colors.length]),
  }));
  const legend = tiles.filter((t) => t.small);
  return (
    <>
      <Box
        ref={ref}
        position="relative"
        h={compact ? "110px" : "clamp(184px, 40vw, 240px)"}
        role="list"
        aria-label="Token distribution"
      >
        {tiles.map(
          ({ symbol, isWchan, x, y, width, height, label, small, color, inline, showValue, font }, i) => (
            <Box
              key={i}
              position="absolute"
              left={x + "%"}
              top={y + "%"}
              width={width + "%"}
              height={height + "%"}
              overflow="hidden"
              role="listitem"
              aria-label={symbol + " " + label}
              {...bind(i)}
            >
              <Flex
                position="absolute"
                inset="1.5px"
                rounded="md"
                overflow="hidden"
                align="center"
                justify="center"
                direction={inline ? "row" : "column"}
                gap={inline ? 1 : 0}
                bg={color}
                color={isWchan ? "accentFg.highlight" : "white"}
              >
                {!small && (
                  <>
                    <Text
                      maxW="100%"
                      isTruncated
                      fontWeight={700}
                      fontSize={font + "px"}
                      lineHeight={inline || !showValue ? "1.05" : "1.2"}
                    >
                      {symbol}
                    </Text>
                    {showValue && (
                      <Text
                        fontSize={Math.max(11, Math.min(15, font - 1)) + "px"}
                        lineHeight={inline || !showValue ? "1.05" : "1.2"}
                      >
                        {label}
                      </Text>
                    )}
                  </>
                )}
              </Flex>
            </Box>
          ),
        )}
      </Box>
      {!!legend.length && (
        <Flex wrap="wrap" columnGap={4} rowGap={1} mt={2} px={1} aria-hidden>
          {legend.map(({ symbol, label, color, index }, i) => (
            <Flex key={i} {...bind(index, true)} align="center" gap={1.5} fontSize="xs">
              <Box bg={color} boxSize="10px" rounded="sm" />
              <Text maxW="120px" isTruncated>
                {symbol}
              </Text>
              <Text color="fg.secondary">{label}</Text>
            </Flex>
          ))}
        </Flex>
      )}
      {tooltip}
    </>
  );
}

export function TokenDistribution({
  model,
  ownerIdentity,
}: {
  model: ReturnType<typeof aggregateBundle>;
  ownerIdentity: OwnerIdentity;
}) {
  const [open, setOpen] = useState(true);
  const shares = useMemo(() => tokenShares(model.rows, model.omitted, model), [model]);
  // Zoom past the largest remaining holding. Keep labels and tooltips relative
  // to the complete portfolio while the remaining tiles fill the available area.
  const [zoom, setZoom] = useState(0);
  const max = Math.max(0, shares.length - 1);
  const offset = Math.min(zoom, max);
  const visible = useMemo(() => shares.slice(offset), [shares, offset]);
  return (
    <Box>
      <Flex align="center" gap={1}>
        <Flex
          as="button"
          type="button"
          aria-expanded={open}
          align="center"
          flex={1}
          py={2}
          px={1}
          gap={1}
          onClick={() => setOpen(!open)}
        >
          <Text fontSize="sm" fontWeight="600">
            Token distribution
          </Text>
          {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
        </Flex>
        {open && max > 0 && (
          <>
            <IconButton
              aria-label="Zoom out"
              type="button"
              size="sm"
              variant="ghost"
              icon={<ZoomIcon />}
              isDisabled={!offset}
              onClick={() => setZoom(offset - 1)}
            />
            <IconButton
              aria-label="Zoom in"
              type="button"
              size="sm"
              variant="ghost"
              icon={<ZoomIcon plus />}
              isDisabled={offset === max}
              onClick={() => setZoom(offset + 1)}
            />
          </>
        )}
      </Flex>
      {open && (
        <ShareMap
          shares={visible}
          offset={offset}
          total={model.tokenTotal}
          ownerIdentity={ownerIdentity}
        />
      )}
    </Box>
  );
}
