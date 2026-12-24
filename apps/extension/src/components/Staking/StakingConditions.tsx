import { Grid, Icon, Text } from "@chakra-ui/react";
import { InfoOutlineIcon, WarningTwoIcon } from "@chakra-ui/icons";
import { formatPenaltyDate } from "./model/stakingFormatting";
import { zeroPenaltyTimestamp } from "./model/stakingModel";
import type { StakingMode, StakingState } from "./types";

export function StakingConditions({ mode, state }: { mode: StakingMode; state: StakingState | null }) {
  const penalty = Number(state?.penaltyBps ?? 0n) / 100;
  const penaltyEnds = formatPenaltyDate(zeroPenaltyTimestamp(state?.lastDepositTimestamp ?? 0n));
  const warning = mode === "unstake" && penalty > 0;

  return (
    <Grid
      templateColumns="auto minmax(0, 1fr)"
      alignItems="start"
      columnGap={2}
      rowGap={1}
      px={3}
      py={3}
      bg={warning ? "status.warning.tint" : "surface.sunken"}
      border="1px solid"
      borderColor={warning ? "status.warning.border" : "border.subtle"}
      borderRadius="lg"
    >
      <Icon
        as={warning ? WarningTwoIcon : InfoOutlineIcon}
        boxSize={4}
        color={warning ? "status.warning.emphasis" : "accent.secondary"}
      />
      <Text fontSize="xs" fontWeight="700">
        {mode === "stake"
          ? "Unstake for free after 7 days"
          : warning
            ? `${penalty.toFixed(1)}% early withdrawal fee`
            : "No early withdrawal fee"}
      </Text>
      <Text gridColumn={mode === "stake" ? "1 / -1" : "2"} fontSize="xs" color="fg.secondary" lineHeight="1.45">
        {mode === "stake"
          ? <>
              The fee drops from 20% to 0% over 7 days.
              <br />
              Remaining stakers share the fees.
            </>
          : warning
            ? `The fee is deducted from the WCHAN you receive.${penaltyEnds ? ` It reaches 0% in ${penaltyEnds}.` : ""}`
            : "Your current stake is outside the 7-day fee window."}
      </Text>
    </Grid>
  );
}
