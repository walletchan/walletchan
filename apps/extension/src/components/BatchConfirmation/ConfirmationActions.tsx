import { shouldConfirmSimulationFailure } from "@/components/RequestConfirmation/simulationFailure";
import { Button, Spinner } from "@chakra-ui/react";
import { SimulationFailureConfirmButton } from "@/components/RequestConfirmation/SimulationFailureConfirmButton";

interface ConfirmActionProps {
  remote?: boolean;
  customConfirm: boolean;
  confirmDisabledReason: string | null;
  simulationReverted: boolean;
  gasEstimateFailed: boolean;
  authorizingDelegation?: boolean;
  submitting: boolean;
  onConfirm: () => void;
}

export function ConfirmAction({
  remote, customConfirm,
  confirmDisabledReason,
  simulationReverted,
  gasEstimateFailed,
  authorizingDelegation,
  submitting,
  onConfirm,
}: ConfirmActionProps) {
  return (
    <SimulationFailureConfirmButton
      disabledReason={confirmDisabledReason}
      isDisabled={!!confirmDisabledReason}
      loadingText={remote ? "Waiting" : undefined}
      isLoading={submitting}
      label={customConfirm ? "Confirm batch" : "Confirm"}
      onConfirm={onConfirm}
      requestKind="batch"
      simulationFailed={shouldConfirmSimulationFailure({ simulationReverted, gasEstimateFailed })}
      authorizingDelegation={authorizingDelegation}
    />
  );
}

interface RejectActionProps {
  submitting: boolean;
  rejecting: boolean;
  onReject: () => void;
}

export function RejectAction({ submitting, rejecting, onReject }: RejectActionProps) {
  return (
    <Button
      variant="secondary"
      w="full"
      onClick={onReject}
      isLoading={rejecting}
      isDisabled={submitting}
      spinner={<Spinner size="sm" sx={{ animationDirection: "reverse" }} />}
    >
      Reject
    </Button>
  );
}
