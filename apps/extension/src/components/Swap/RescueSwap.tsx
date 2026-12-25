import { useMemo, useState } from "react";
import { Button, HStack, Text } from "@chakra-ui/react";
import { WarningTwoIcon } from "@chakra-ui/icons";
import { formatUnits, isAddress } from "viem";
import type { Account } from "@/chrome/types";
import type { Submitted } from "@/chrome/rescue/sponsoredTypes";
import { useThemedToast } from "@/hooks/useThemedToast";
import { ConfirmationScreen, type ConfirmationScreenProps } from "@/components/ui";
import { SponsoredConfirmationScreen } from "@/components/Rescue/SponsoredCalls";
import { submissionMessage } from "../Rescue/rescueRequests";
import { ReviewMinimum, ReviewRecipient } from "./ReviewDestination";
import type { PreparedSwapTxEntry, SwapConfirmationProps } from "./swapViewTypes";
import SwapConfirmation from "./SwapConfirmation";
import { SwapPriceImpactNotice } from "./SwapPriceImpactNotice";

export function RescueDecisionScreen({
  source,
  entries,
  disabled,
  onBusyChange,
  onSubmitted,
  ...screen
}: ConfirmationScreenProps & {
  source?: Account;
  entries: PreparedSwapTxEntry[];
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onSubmitted: (result: Submitted) => void;
}) {
  const toast = useThemedToast();
  const target = useMemo(() => ({ kind: "swap" as const, entries }), [entries]);
  const output = entries.find((entry) => entry.rescueOutput)?.rescueOutput;
  if (screen.confirmAction) return <ConfirmationScreen {...screen} />;
  if (
    !output ||
    !isAddress(output.recipient) ||
    !source?.compromised ||
    entries.some((entry) => entry.tx.from.toLowerCase() !== source.address.toLowerCase())
  ) {
    return (
      <ConfirmationScreen {...screen} confirmAction={
        <Text role="alert" color="status.error.emphasis">Account changed. Go back to review again.</Text>
      } />
    );
  }
  const chainId = entries[0].tx.chainId;
  return (
    <SponsoredConfirmationScreen
      {...screen}
      actionSummary={output.chainId !== chainId && (
        <HStack align="start" color="status.warning.emphasis" spacing={2}>
          <WarningTwoIcon boxSize={3.5} aria-hidden mt="2px" />
          <Text fontSize="xs">The bridge may refund the exposed wallet.</Text>
        </HStack>
      )}
      sponsorship={{
        source, chainId, target, disabled, onBusyChange,
        onSubmitted: (result) => {
          const recorded = !!result.txIds.length;
          toast({
            title: !recorded
              ? "Check the hash in Rescue funds before retrying."
              : result.accepted
                ? submissionMessage(result.record)
                : "Submission uncertain. Check Activity before retrying.",
            status: recorded && result.accepted ? "info" : "warning",
          });
          onSubmitted(result);
        },
      }}
    />
  );
}

export function RescueSwapConfirmation(
  props: SwapConfirmationProps & {
    rescueAccount?: Account;
    onSwapInitiated: (txId?: string) => void;
  },
) {
  const [busy, setBusy] = useState(false);
  const { rescueAccount, transactions, impactReview } = props;
  const output = transactions.at(-1)?.rescueOutput;
  if (!rescueAccount || rescueAccount.id !== props.accountId || !output || !isAddress(output.recipient)) {
    return (
      <ConfirmationScreen
        title="Review"
        onBack={props.onCancel}
        outcome={<Text role="alert">Account changed. Go back to refresh the quote.</Text>}
      />
    );
  }
  return (
    <RescueDecisionScreen
      source={rescueAccount}
      entries={transactions}
      onBusyChange={setBusy}
      disabled={impactReview.decision.blocked || !!props.isConfirmDisabled || props.isSubmitting}
      onSubmitted={({ txIds }) => props.onSwapInitiated(txIds.at(-1))}
      title={props.bridgeMeta ? "Review bridge" : "Review swap"}
      onBack={props.onCancel}
      isBackDisabled={busy || props.isSubmitting}
      outcome={
        <SwapConfirmation
          {...props}
          embedded
          destinationDetails={
            <>
              <ReviewMinimum
                amount={
                  formatUnits(BigInt(output.minimum), props.buyTokenDecimals) + " " + props.buyTokenInfo.symbol
                }
              />
              <ReviewRecipient address={output.recipient} chainId={output.chainId} />
            </>
          }
        />
      }
      actionNotice={
        impactReview.decision.requiresAcknowledgement && (
          <SwapPriceImpactNotice {...impactReview} isSubmitting={busy} />
        )
      }
      rejectAction={
        <Button variant="secondary" fontSize="sm" px={2} isDisabled={busy || props.isSubmitting} onClick={props.onRefreshQuote}>
          Refresh quote
        </Button>
      }
    />
  );
}
