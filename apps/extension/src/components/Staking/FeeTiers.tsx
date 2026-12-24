import { feeTiers } from "@walletchan/shared/feeTiers";
import type { StakingApy } from "./types";
import { formatStakingBalance } from "./model/stakingFormatting";
import { useMemo, useRef, useState } from "react";
import { ChevronRightIcon, CheckIcon } from "@chakra-ui/icons";
import {
  Box, Button, Drawer, DrawerBody, DrawerCloseButton, DrawerContent, DrawerHeader,
  DrawerOverlay, Flex, Icon, Text, Tooltip, type TooltipProps, useDisclosure, usePrefersReducedMotion,
} from "@chakra-ui/react";
import { keyframes } from "@emotion/react";
import { isDarkThemeId, useTheme } from "@/theme";
import { compactShares, minimumShares, type FeeTier } from "./model/feeTier";

// The quote API remains authoritative for actual fees.
const discount = (index: number) => 100 - feeTiers[index].bps * 100 / feeTiers[0].bps;
const ranks = [
  { name: "Rookie", off: discount(0), color: "#bccada", ink: "#48586d", glyph: "M2 4h4v2h4v2h4V6h4V4h4v7h-4v3h-4v3h-4v-3H6v-3H2z" },
  { name: "Elite", off: discount(1), color: "#70c4ff", ink: "#055da6", glyph: "M1 9l5-6h12l5 6-11 13z" },
  { name: "Legend", off: discount(2), color: "#c299ff", ink: "#7130b9", glyph: "M0 4l8 4-2 4-4-3zM2 11l5 2 2 5-5-3zM24 4l-8 4 2 4 4-3zM22 11l-5 2-2 5 5-3z" },
  { name: "God-Tier", off: discount(3), color: "#ffcb55", ink: "#925409", glyph: "M1 5l6 5 5-8 5 8 6-5-3 12H4zM4 19h16v3H4z" },
] as const;

const legendGem = "M12 1L19 11 12 23 5 11Z";

// Hold the reflection outside the badge for one second between sweeps.
const sweepMs = 1150;
const cycleMs = sweepMs + 1000;
const shine = keyframes`
  0% { clip-path: polygon(-18% 0, 0 0, -32% 100%, -50% 100%) }
  ${100 * sweepMs / cycleMs}%, 100% { clip-path: polygon(135% 0, 153% 0, 121% 100%, 103% 100%) }
`;


export function RankBadge({ index, size = 16 }: { index: number; size?: number }) {
  const rank = ranks[index];
  const reduced = usePrefersReducedMotion();
  return (
    <Icon aria-hidden="true" boxSize={size + "px"} viewBox="0 0 24 24" flexShrink={0}>
      <path d={rank.glyph} fill="currentColor" />
      {rank.name === "God-Tier" && (
        <>
          <path d="M4 19h16v3H4z" fill="#c37b13" />
          <path d="M12 8l2.5 4-2.5 4-2.5-4z" fill="#ad2044" />
        </>
      )}
      {index === 1 && <path d="M1 9h22M6 3l3 6 3 13 3-13 3-6" fill="none" stroke="var(--chakra-colors-surface-base)" strokeWidth="1.2" />}
      {rank.name === "Legend" && (
        <g>
          <path d={legendGem} fill="#ffce65" stroke="#572383" strokeWidth="1" />
          <path d="M12 4L16.5 11 12 20 7.5 11Z" fill="#8124de" />
          <path d="M12 4L7.5 11H12Z" fill="#fff4ff" />
          <path d="M12 4L16.5 11H12Z" fill="#db91ff" />
          <path d="M12 20L16.5 11H12Z" fill="#4c1299" />
        </g>
      )}
      {!reduced && (
        <Box as="g" animation={`${shine} ${cycleMs}ms linear infinite`}
          fill={rank.name === "God-Tier" ? "#fff9cf" : "#fff"} opacity={0.76}>
          <path d={rank.glyph} />
          {rank.name === "Legend" && <path d={legendGem} />}
        </Box>
      )}
    </Icon>
  );
}

export function useRankColor(index: number) {
  const { themeId } = useTheme();
  return isDarkThemeId(themeId) ? ranks[index].color : ranks[index].ink;
}

export function StakeRank({ index }: { index: number }) {
  const color = useRankColor(index);
  return (
    <Flex as="span" align="center" gap={1} color={color} fontSize="sm" fontWeight="700" whiteSpace="nowrap">
      <RankBadge index={index} />{ranks[index].name}
    </Flex>
  );
}

export function FeeRankTrigger({ tier, quotedFee = null, onStake }: {
  tier: FeeTier; quotedFee?: string | null; onStake: () => void;
}) {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const index = tier?.index ?? null;
  const rate = quotedFee !== null ? `${quotedFee}%` : index === null ? "—" : fee(ranks[index].off);
  return (
    <>
      <Flex as="button" type="button" aria-label="View fee tiers" aria-haspopup="dialog"
        onClick={onOpen} align="center" justify="space-between" w="full" minH="36px"
        rounded="md" fontSize="sm" fontWeight="600" color="fg.secondary" _hover={{ bg: "surface.raised" }}>
        <Text as="span" fontSize="xs">Swap fee {rate}</Text>
        <Flex as="span" align="center" gap={1}>
          {index === null ? "Fee tiers" : <StakeRank index={index} />}
          <ChevronRightIcon boxSize={4} />
        </Flex>
      </Flex>
      <FeeTierDrawer isOpen={isOpen} onClose={onClose} tier={tier} onStake={onStake} />
    </>
  );
}

interface DrawerProps {
  onStake?: () => void;
  tier: FeeTier;
  isOpen: boolean;
  onClose: () => void;
}

function TierProgress({ tier }: { tier: FeeTier }) {
  const accent = useRankColor(tier?.index ?? 0);
  const reduced = usePrefersReducedMotion();
  if (!tier) return <Text fontSize="xs" color="fg.secondary">Staked balance unavailable</Text>;
  const next = ranks[tier.index + 1];
  return (
    <Box>
      <Flex justify="space-between" gap={1} align="center" fontSize="xs" fontWeight="600" wrap="wrap">
        <Text>{compactShares(tier.balance)} sWCHAN</Text>
        <Text color="fg.secondary">{next ? `${compactShares(tier.remaining, true)} to ${next.name}` : "Highest rank"}</Text>
      </Flex>
      <Box h="5px" rounded="full" bg="border.default" mt={2} overflow="hidden">
        <Box h="full" bg={accent} transformOrigin="left" transform={`scaleX(${tier.progress})`}
          transition={reduced ? "none" : "transform 360ms ease-out, background-color 200ms"} />
      </Box>
    </Box>
  );
}

export function RankAvatarBadge({ index }: { index: number }) {
  const color = useRankColor(index);
  const label = `Rank: ${ranks[index].name}`;
  return (
    <Tooltip label={label} placement="bottom" openDelay={180} gutter={8}>
      <Box role="img" aria-label={label} tabIndex={0} position="absolute" inset="-3px"
        color={color} border="1.5px solid" rounded="md">
        <Box position="absolute" right="-6px" bottom="-5px" display="grid" placeItems="center"
          bg="surface.base" boxSize="15px" rounded="full">
          <RankBadge index={index} size={12} />
        </Box>
      </Box>
    </Tooltip>
  );
}

// Point Popper at the cursor while keeping the row as the keyboard focus anchor.
function useCursorAnchor() {
  const point = useRef<{ x: number; y: number } | null>(null);
  const update = useRef<(() => void) | null>(null);
  const modifiers = useMemo<TooltipProps["modifiers"]>(() => [{
    name: "cursorAnchor",
    enabled: true,
    phase: "beforeRead",
    effect: ({ instance }) => {
      update.current = instance.update;
      return () => { update.current = null; };
    },
    fn: ({ state }) => {
      if (!point.current) return;
      const rect = state.rects.reference;
      const row = state.elements.reference.getBoundingClientRect();
      const inset = state.rects.popper.width / 2 + 8;
      const x = Math.max(inset, Math.min(point.current.x, window.innerWidth - inset));
      rect.x += x - row.left;
      rect.y += point.current.y - row.top;
      rect.width = rect.height = 0;
    },
  }], []);
  return {
    modifiers,
    onMouseMove(event: React.MouseEvent) {
      point.current = { x: event.clientX, y: event.clientY };
      update.current?.();
    },
    onMouseLeave() { point.current = null; },
  };
}

export function StakingTierRow({ tier, apy }: { tier: FeeTier; apy: StakingApy | null }) {
  const drawer = useDisclosure();
  const color = useRankColor(tier?.index ?? 0);
  const cursor = useCursorAnchor();
  const [overApy, setOverApy] = useState(false);
  const balance = tier ? `${formatStakingBalance(tier.balance)} sWCHAN` : undefined;
  const breakdown = apy ? `WCHAN ${apy.wchanApy.toFixed(1)}% + WETH ${apy.wethApy.toFixed(1)}%` : undefined;
  return (
    <>
      <Tooltip label={overApy ? breakdown : balance} placement={overApy ? "top" : "bottom"}
        modifiers={cursor.modifiers} gutter={14} openDelay={180}
        isDisabled={drawer.isOpen} maxW="calc(100vw - 24px)">
        <Flex as="button" type="button" align="center" textAlign="left" gap={2} w="full" py={1}
          onMouseMove={cursor.onMouseMove} onMouseLeave={cursor.onMouseLeave}
          aria-label="View fee tiers" aria-haspopup="dialog" onClick={drawer.onOpen}
          rounded="lg" _hover={{ bg: "surface.raised" }}>
          {tier && <Box as="img" src={`/fee-ranks/${tier.index}.webp`} alt="" boxSize="clamp(48px, 16vw, 66px)" objectFit="contain" />}
          <Box flex={1} minW={0}>
            <Flex align="center" justify="space-between" gap={1} mb={1}>
              <Flex align="center" color={color} fontWeight="700" gap={1} fontSize="clamp(14px, 4.4vw, 16px)">
                {tier && <RankBadge index={tier.index} />}
                {tier ? ranks[tier.index].name : "Fee tiers"}
              </Flex>
              <Flex align="baseline" gap={1} whiteSpace="nowrap" fontSize="xs" fontWeight="600"
                color="fg.secondary" onMouseEnter={() => setOverApy(true)} onMouseLeave={() => setOverApy(false)}>
                7D APY
                <Text as="span" fontSize="sm" fontWeight="800" color="accent.highlight">
                  {apy ? `${apy.totalApy.toFixed(2)}%` : "—"}
                </Text>
              </Flex>
            </Flex>
            <TierProgress tier={tier} />
          </Box>
          <ChevronRightIcon boxSize={5} color="fg.secondary" />
        </Flex>
      </Tooltip>
      <FeeTierDrawer tier={tier} isOpen={drawer.isOpen} onClose={drawer.onClose} />
    </>
  );
}

const reveal = keyframes`
  from { transform: translateY(9px) scale(.86); opacity: 0 }
  65% { transform: translateY(-2px) scale(1.045); opacity: 1 }
  to { transform: none }
`;

const spark = keyframes`
  from { transform: translateY(14px) scale(0) }
  22.5% { transform: scale(1) }
  50%, 100% { transform: translateY(-14px) scale(0) }
`;

const fee = (discount: number) => (feeTiers[0].bps / 100 * (1 - discount / 100)).toFixed(2) + "%";

export function FeeTierDrawer({ tier, isOpen, onClose, onStake }: DrawerProps) {
  const { themeId, tokens } = useTheme();
  const dark = isDarkThemeId(themeId);
  const reduced = usePrefersReducedMotion();
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [inspected, setInspected] = useState<number | null>(null);
  const detailIndex = hovered ?? inspected ?? tier?.index ?? 0;
  const detail = ranks[detailIndex];
  const detailColor = useRankColor(detailIndex);
  const columns = "minmax(0, 1fr) 23% 21% 18%";

  return (
    <Drawer placement="bottom" isOpen={isOpen} onClose={onClose} onCloseComplete={() => { setHovered(null); setInspected(null); }} returnFocusOnClose>
      <DrawerOverlay />
      <DrawerContent maxW="480px" mx="auto" maxH="100dvh" bg="surface.base" color="fg.primary"
        borderTopRadius={tokens.radii.modal} overflow="hidden">
        <DrawerCloseButton aria-label="Close fee tiers" boxSize="44px" top={1} />
        <DrawerHeader px={4} pt={4} pb={2} pr={12}>
          <Text as="h2" fontSize="clamp(15px, 4.6vw, 18px)" lineHeight="1.25">Stake $WCHAN and lower fees!</Text>
        </DrawerHeader>
        <DrawerBody px={4} pt={0} pb={4} overflowY="auto">
          <Box aria-live="polite" aria-atomic="true">
            <Flex align="center" gap="5%" py={2} sx={{ touchAction: "pan-y pinch-zoom" }}
              onTouchStart={({ touches }) => {
                touch.current = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
              }}
              onTouchCancel={() => { touch.current = null; }}
              onTouchEnd={({ changedTouches }) => {
                if (!touch.current) return;
                const dx = changedTouches[0].clientX - touch.current.x;
                const dy = changedTouches[0].clientY - touch.current.y;
                touch.current = null;
                if (Math.abs(dx) > Math.max(36, Math.abs(dy) * 1.5)) {
                  const target = detailIndex + (dx < 0 ? 1 : -1);
                  if (ranks[target]) setInspected(target);
                }
              }}>
              <Box key={detail.name} w="42%" maxW="166px" aspectRatio={1} position="relative"
                animation={reduced ? undefined : `${reveal} 320ms ease-out`}>
                <Box as="img" src={`/fee-ranks/${detailIndex}.webp`} alt="" w="full" h="full" objectFit="contain" />
                {!reduced && detail.off === 100 && ["4%", "17%", "80%", "94%"].map((left, i) => (
                  <Box key={left} aria-hidden="true" position="absolute" left={left} top={i % 2 ? "18%" : "65%"}
                    bg={i % 2 ? detailColor : "cyan.400"} boxSize="12px" transform="scale(0)"
                    clipPath="polygon(40% 0,60% 0,60% 40%,100% 40%,100% 60%,60% 60%,60% 100%,40% 100%,40% 60%,0 60%,0 40%,40% 40%)"
                    animation={`${spark} 1360ms ${i * 95}ms ease-out infinite both`} />
                ))}
              </Box>
              <Box>
                <Flex color={detailColor} align="center" gap={1.5} fontWeight="700" fontSize="md">
                  <RankBadge key={hovered ?? "rest"} index={detailIndex} size={18} />{detail.name}
                </Flex>
                <Text lineHeight="1.2" fontWeight="800" letterSpacing="-0.05em"
                  fontSize={detail.off ? "clamp(36px, 11vw, 48px)" : "2xl"}>
                  {detail.off ? <>{detail.off}% <Text as="span" fontSize="lg" letterSpacing="0">OFF</Text></> : "Standard"}
                </Text>
                <Text color="fg.secondary" fontSize="sm" mt={1}>{fee(detail.off)} swap fee</Text>
              </Box>
            </Flex>
            <Box mt={2} mb={5}><TierProgress tier={tier} /></Box>
          </Box>
          <Box display="grid" gridTemplateColumns={columns} textAlign="right" fontSize="xs" fontWeight="700" color="fg.primary" pb={1.5}>
            <Text textAlign="left">Rank</Text><Text>sWCHAN</Text><Text>Discount</Text><Text>Fee</Text>
          </Box>
          <Box mx={-4} onPointerLeave={() => setHovered(null)}>
            {ranks.map((rank, i) => {
              const selected = tier?.index === i;
              const color = dark ? rank.color : rank.ink;
              return (
                <Box key={rank.name} as="button" type="button" cursor="default" aria-current={selected ? "true" : undefined}
                  onPointerEnter={(event: React.PointerEvent<HTMLButtonElement>) => {
                    if (event.pointerType === "mouse") setHovered(i);
                  }}
                  onClick={() => { setHovered(null); setInspected(i); }}
                  w="full" px={4} display="grid" gridTemplateColumns={columns}
                  textAlign="right" alignItems="center" h="clamp(48px, 8.8vh, 62px)"
                  borderTop="1px solid" borderColor="border.default" fontSize="clamp(12px, 3.6vw, 14px)"
                  bg={selected ? rank.ink : "transparent"}
                  color={selected ? "white" : "fg.primary"}
                  transition={reduced ? "none" : "background-color 160ms ease-out"}
                  _hover={selected ? undefined : { bg: color + (dark ? "38" : "24") }}
                  _focusVisible={{ outline: "2px solid", outlineColor: "border.focus", outlineOffset: "-2px" }}>
                  <Flex gap={1.5} align="center" fontWeight="700">
                    <Box as="img" src={`/fee-ranks/${i}.webp`} alt="" boxSize="clamp(26px, 8.5vw, 38px)" objectFit="contain" />
                    {rank.name}
                    {selected && <CheckIcon boxSize="10px" />}
                  </Flex>
                  <Text fontWeight="700" color={selected ? "inherit" : "fg.secondary"}>{i ? compactShares(minimumShares[i]) + "+" : "<" + compactShares(minimumShares[1])}</Text>
                  <Text color={selected ? "inherit" : color} fontWeight="800" fontSize="md">{rank.off ? rank.off + "%" : "—"}</Text>
                  <Text sx={{ fontVariantNumeric: "tabular-nums" }}>{fee(rank.off)}</Text>
                </Box>
              );
            })}
          </Box>
          {onStake && <Button type="button" variant="brand" w="full" mt={3} onClick={onStake}>
            Stake $WCHAN
          </Button>}
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}
