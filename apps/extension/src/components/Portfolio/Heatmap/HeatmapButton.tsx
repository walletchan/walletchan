import { useMemo, useState, type ReactNode } from "react";
import {
  Box, Button, Grid, HStack, IconButton, Modal, ModalContent, ModalOverlay, Text, Tooltip,
} from "@chakra-ui/react";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, ViewIcon, ViewOffIcon } from "@chakra-ui/icons";
import type { Account } from "@/chrome/types";
import AccountSettingsIdentity from "@/components/AccountSettingsIdentity";
import { AppHeader, AppScreen, ScreenBody } from "@/components/ui";
import { etherscanAddressUrl } from "@/constants/externalUrls";
import { useEnsIdentities } from "@/hooks/useEnsIdentities";
import { formatUsd } from "@/lib/currencyFormatUtils";
import type { PortfolioChartSnapshot } from "../usePortfolioChartSnapshots";
import { useCursorTooltip } from "../Bundle/useCursorTooltip";
import { calendar, dailyChanges } from "./model";

interface Props {
  identity: ReactNode;
  history: readonly PortfolioChartSnapshot[];
  hidden: boolean;
  onToggle: () => void;
}

export function HeatmapButton(props: Props) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <>
    <Tooltip label="Heatmap" placement="bottom-end" hasArrow={false} isDisabled={open}>
      <IconButton size="sm" ml="auto" flexShrink={0} variant="ghost" color="fg.secondary"
        aria-label="Heatmap" icon={<CalendarIcon boxSize={4} />} onClick={() => setOpen(true)} />
    </Tooltip>
    {open && <Modal isOpen onClose={close} size="full" motionPreset="none">
      <ModalOverlay bg="surface.base" />
      <ModalContent my={0} h="100%" maxW="480px" aria-label="Balance heatmap">
        <Heatmap {...props} onBack={close} />
      </ModalContent>
    </Modal>}
  </>;
}

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact", maximumSignificantDigits: 2,
});
function percentLabel(value: number | null, short = false) {
  if (value === null) return "—";
  if (value === 0) return "0%";
  const sign = value < 0 ? "-" : "+";
  const magnitude = Math.abs(value);
  if (magnitude < 0.01) return sign + (short ? "<.01%" : "<0.01%");
  if (short || magnitude >= 1_000_000) return sign + compact.format(magnitude) + "%";
  return sign + magnitude.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%";
}

function compactUsd(value: number) {
  const magnitude = Math.abs(value);
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  if (magnitude > 0 && magnitude < 0.01) return sign + "<$.01";
  if (magnitude >= 100 && magnitude < 999.5) return sign + "$" + Math.round(magnitude);
  return sign + "$" + compact.format(magnitude);
}

const monthName = (date: Date, month: "short" | "long") =>
  date.toLocaleString("en-US", { month, timeZone: "UTC" });
const signed = (value: number) => (value > 0 ? "+" : "") + formatUsd(value);
const tone = (value: number) =>
  value > 0 ? "chart.positive" : value < 0 ? "chart.negative" : "fg.primary";
const monthIndex = (date: Date) => date.getUTCFullYear() * 12 + date.getUTCMonth();

export function HeatmapAccount({ account }: { account: Account }) {
  const { identities } = useEnsIdentities([account.address], 1, { resolveAddresses: [] });
  const identity = identities.get(account.address.toLowerCase());
  return (
    <AccountSettingsIdentity account={account} resolvedAvatar={identity?.avatar ?? null}
      resolvedName={identity?.name ?? null} explorerUrl={etherscanAddressUrl(account.address)} />
  );
}

function Heatmap({ identity, history, hidden, onToggle, onBack }: Props & { onBack: () => void }) {
  const now = new Date();
  const earliest = monthIndex(new Date(history[0]?.timestamp ?? now.getTime()));
  const latest = monthIndex(now);
  const [cursor, setCursor] = useState(latest);
  const [yearly, setYearly] = useState(false);
  const year = Math.floor(cursor / 12);
  const month = cursor % 12;
  const days = useMemo(() => dailyChanges(history), [history]);
  const { cells, total, totalPercent, count, peak } = useMemo(
    () => calendar(days, year, yearly ? null : month), [days, year, month, yearly],
  );
  const { item, bind, renderTooltip, dismiss } = useCursorTooltip(cells);
  const active = item?.recorded ? item : undefined;
  const detail = active && !yearly ? days.get(active.date.getTime()) : undefined;
  const move = (direction: number) => {
    setCursor(Math.max(earliest, Math.min(latest, cursor + direction * (yearly ? 12 : 1))));
    dismiss();
  };
  const show = count > 0;

  return <AppScreen>
    <AppHeader title="Balance heatmap" onBack={onBack} trailing={
      <IconButton aria-label={hidden ? "Show portfolio values" : "Hide portfolio values"}
        icon={hidden ? <ViewOffIcon /> : <ViewIcon />} variant="ghost" size="sm" onClick={onToggle} />
    } />
    <ScreenBody pt={3} sx={{ fontVariantNumeric: "tabular-nums" }}>
      {identity}
      <HStack mt={4} mb={3} justify="space-between" spacing={1}>
        <HStack spacing={0} ml={-2}>
          <IconButton size="sm" variant="ghost" aria-label="Previous period" icon={<ChevronLeftIcon boxSize={5} />}
            isDisabled={yearly ? year <= Math.floor(earliest / 12) : cursor <= earliest} onClick={() => move(-1)} />
          <Text fontSize="sm" fontWeight="700" whiteSpace="nowrap" aria-live="polite">
            {yearly ? year : monthName(cells[0].date, "short") + " " + year}
          </Text>
          <IconButton size="sm" variant="ghost" aria-label="Next period" icon={<ChevronRightIcon boxSize={5} />}
            isDisabled={yearly ? year >= now.getUTCFullYear() : cursor >= latest} onClick={() => move(1)} />
        </HStack>
        <HStack spacing={0} bg="surface.raised" borderRadius="md" p="3px">
          {["Month", "Year"].map((label, i) => {
            const pressed = yearly === !!i;
            return <Button key={label} size="xs" px={3} variant="ghost" aria-pressed={pressed}
              bg={pressed ? "surface.raisedHover" : "transparent"} color={pressed ? "fg.primary" : "fg.secondary"}
              onClick={() => { dismiss(); setYearly(!!i); }}>{label}</Button>;
          })}
        </HStack>
      </HStack>
      <Box mb={3}>
        <Text fontSize="xs" color="fg.secondary">Balance change · {hidden ? "%" : "USD"}</Text>
        <Text fontSize="xl" fontWeight="700" lineHeight="short" color={show ? tone(total) : "fg.primary"}
          overflowWrap="anywhere">{!show ? "—" : hidden ? percentLabel(totalPercent) : signed(total)}</Text>
      </Box>
      <Grid templateColumns={yearly ? "repeat(3, minmax(0, 1fr))" : "repeat(7, minmax(0, 1fr))"} gap="4px">
        {!yearly && ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(day =>
          <Text key={day} textAlign="center" color="fg.secondary" fontSize="xs" mb={1}>{day}</Text>)}
        {cells.map(({ date, change: value, percent, recorded }, i) => {
          const amount = value === null ? "" : hidden
            ? percentLabel(percent, !yearly || Math.abs(percent ?? 0) >= 10000)
            : yearly && Math.abs(value) < 10000 ? signed(value) : compactUsd(value);
          const name = monthName(date, "short");
          const label = yearly ? name : name + " " + date.getUTCDate();
          const exact = value === null ? label :
            [label, ...(hidden ? [] : [signed(value)]), percentLabel(percent)].join(" · ");
          const isActive = active?.date === date;
          return <Box as="button" key={label} disabled={!recorded}
            aria-label={exact} {...(recorded ? bind(i) : {})}
            gridColumn={!yearly && !i ? String(date.getUTCDay() + 1) : undefined}
            h={yearly ? "59px" : "clamp(36px, 6.7vh, 48px)"} position="relative"
            display="flex" flexDir="column" justifyContent="center" alignItems="center"
            borderRadius="md" bg="surface.raised" cursor={yearly && recorded ? "pointer" : "default"}
            outline={isActive ? "1px solid" : undefined} outlineColor="accent.highlight"
            _focusVisible={{ outline: "2px solid", outlineColor: "accent.highlight" }}
            onClick={yearly ? () => {
              dismiss();
              setCursor(year * 12 + i);
              setYearly(false);
            } : undefined}>
            {!!value && <Box position="absolute" inset={0} borderRadius="inherit" bg={tone(value)}
              opacity={0.10 + 0.22 * Math.sqrt(Math.abs(value) / peak)} />}
            <Text as="span" position="relative" fontWeight="600" fontSize="xs"
              color={recorded ? "fg.primary" : "fg.muted"}>{yearly ? name : i + 1}</Text>
            {value !== null && <Text as="span" position="relative" color={tone(value)} fontWeight="700"
              fontSize={yearly ? "sm" : amount.length > 5 ? "clamp(8px, 2.65vw, 10px)" : "10px"}
              letterSpacing="-0.03em" lineHeight="short">
              {amount}
            </Text>}
          </Box>;
        })}
      </Grid>
      {active && renderTooltip(
        <Box p={3} sx={{ fontVariantNumeric: "tabular-nums" }} overflowWrap="anywhere">
          <HStack justify="space-between" fontSize="xs" color="fg.secondary">
            <Text fontWeight="600">{monthName(active.date, "long")} {yearly ? year : active.date.getUTCDate()}</Text>
            <Text>UTC</Text>
          </HStack>
          <HStack align="baseline" spacing={2} flexWrap="wrap" rowGap={0} color={tone(active.change ?? 0)}>
            {active.change === null ? <Text fontWeight="600">First snapshot</Text> : <>
              {!hidden && <Text fontSize="lg" fontWeight="700">{signed(active.change)}</Text>}
              <Text fontSize={hidden ? "lg" : "xs"} fontWeight="700">{percentLabel(active.percent)}</Text>
            </>}
          </HStack>
          {!hidden && detail && <Box mt={2} pt={2} borderTopWidth="1px" borderColor="border.subtle" fontSize="xs">
            {detail.change !== null && <HStack justify="space-between">
              <Text color="fg.secondary">Start</Text>
              <Text fontWeight="500">{formatUsd(detail.first)}</Text>
            </HStack>}
            <HStack justify="space-between">
              <Text color="fg.secondary">{detail.change === null ? "Balance" : "End"}</Text>
              <Text fontWeight="500">{formatUsd(detail.close)}</Text>
            </HStack>
          </Box>}
        </Box>, hidden ? 154 : 216,
      )}
      {!count && <Text mt={3} fontSize="xs" color="fg.secondary">
        Changes appear once there are comparable snapshots.
      </Text>}
    </ScreenBody>
    <Text as="footer" flexShrink={0} pt={1} pb={3} fontSize="xs" color="fg.secondary" textAlign="center">
      Based on local portfolio snapshots
    </Text>
  </AppScreen>;
}
