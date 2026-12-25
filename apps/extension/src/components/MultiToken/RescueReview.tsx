import { useEffect, useState } from "react";
import { Button, HStack, Text, VStack } from "@chakra-ui/react";
import type { Account } from "@/chrome/types";
import ChainIcon from "@/components/ChainIcon";
import { RescueDecisionScreen } from "../Swap/RescueSwap";
import { SwapPriceImpactNotice } from "../Swap/SwapPriceImpactNotice";
import { useImpactAcknowledgement } from "../Swap/useSwapPriceImpactDecision";
import { GroupReview, type RecipientStatus } from "./GroupReview";
import { ReviewOverview } from "./ReviewOverview";
import { impact } from "./model";
import type { Review } from "./prepare";

/** Separate explicit reviews. Never submit another network on the user's behalf. */
export function RescueReview({
  review,
  source,
  network,
  allowed,
  onBack,
  onDone,
}: {
  review: Review;
  source?: Account;
  network: (id: number) => string;
  allowed: boolean;
  onBack: () => void;
  onDone: (txId?: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [recipient, setRecipient] = useState<RecipientStatus>("checking");
  const { groups, output, expiresAt } = review;
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!output) return;
    const id = setTimeout(() => setExpired(true), Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(id);
  }, [expiresAt, output]);
  const group = groups[index];
  const worst = output
    ? Math.max(0, ...group.legs.map((leg) => impact(leg, leg.quote!.buyAmount, output) ?? 0))
    : null;
  const decision = useImpactAcknowledgement(worst, JSON.stringify([review, index]));
  const reviewWithRecipient: Review = { ...review, groups: [group] };
  // Only direct sends need source-chain contract consent. Swaps receive on the output chain.
  const step = output ? { ...reviewWithRecipient, recipient: null } : reviewWithRecipient;
  const invalid = !source || !allowed || !review.recipient;
  return (
    <RescueDecisionScreen
      source={source}
      entries={group.transactions}
      disabled={decision.blocked || (!output && recipient !== "ready")}
      onBusyChange={setBusy}
      onSubmitted={({ accepted, txIds }) => {
        if (!accepted || !txIds.length || index + 1 === groups.length) return onDone(groups.length === 1 ? txIds.at(-1) : undefined);
        setBusy(false);
        setRecipient("checking");
        setIndex(index + 1);
      }}
      key={group.chainId}
      title={output ? "Review swap" : "Review send"}
      onBack={index ? () => onDone() : onBack}
      isBackDisabled={busy}
      sectionSpacing={1}
      navigation={
        groups.length > 1 && (
          <VStack align="stretch" spacing={1} mb={2}>
            <HStack spacing={2}>
              <ChainIcon chainId={group.chainId} chainName={group.chainName} size="18px" withChip />
              <Text fontWeight="600" fontSize="sm" flex={1}>
                {group.chainName}
              </Text>
              <Text fontSize="xs" color="fg.secondary">
                Network {index + 1} of {groups.length}
              </Text>
            </HStack>
            <Text fontSize="xs" color="fg.secondary">
              {index
                ? "Previous submissions are in Activity. Check before retrying."
                : "Each network settles separately."}
            </Text>
          </VStack>
        )
      }
      outcome={
        <ReviewOverview
          review={reviewWithRecipient}
          network={network}
          recipientChainId={output?.chainId ?? group.chainId}
        />
      }
      advancedLabel="Transactions"
      advancedDetails={
        <GroupReview
          group={group}
          review={step}
          busy={busy}
          sponsored
          onRecipientChange={(_, next) => setRecipient(next)}
        />
      }
      actionNotice={
        invalid || expired ? (
          <Text role="alert" fontSize="sm" color="status.warning.emphasis">
            {invalid ? "Selection changed. Review it again." : "Quotes expired. Check Activity before retrying."}
          </Text>
        ) : (
          decision.requiresAcknowledgement && (
            <SwapPriceImpactNotice priceImpact={worst} decision={decision} isSubmitting={busy} />
          )
        )
      }
      rejectAction={
        !invalid &&
        !expired && (
          <Button variant="secondary" fontSize="sm" px={2} isDisabled={busy} onClick={index ? () => onDone() : onBack}>
            {index ? "Stop here" : "Edit"}
          </Button>
        )
      }
      confirmAction={
        (invalid || expired) && (
          <Button variant="secondary" fontSize="sm" px={2} isDisabled={busy} onClick={index ? () => onDone() : onBack}>
            {index ? "View Activity" : "Edit"}
          </Button>
        )
      }
    />
  );
}
