import { HStack, Spinner, Text } from "@chakra-ui/react";
import type { ConfirmationState } from "./types";
import type { SplitPriorTxState } from "./useSplitPriorTxState";

interface RequestStatusProps {
  gasValid: boolean;
  splitState: SplitPriorTxState;
  state: ConfirmationState;
  isLaterSplitTransaction: boolean;
}

export function RequestStatus({
  gasValid,
  splitState,
  state,
  isLaterSplitTransaction,
}: RequestStatusProps) {
  if (state === "submitting" || (splitState.ready && (!isLaterSplitTransaction || gasValid))) return null;
  return (
    <HStack
      justify="center"
      py={3}
      bg="bg.muted"
      border="1px solid"
      borderColor="border.default"
      borderRadius="lg"
    >
      {!splitState.ready && <Spinner size="sm" color="text.secondary" />}
      <Text fontSize="sm" color="text.secondary" fontWeight="700">
        {!splitState.ready
          ? splitState.label
          : "Estimating gas with new chain state…"}
      </Text>
    </HStack>
  );
}
