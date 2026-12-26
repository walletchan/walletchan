import { walletBroadcastsSwap } from "../Swap/swapSubmissionModel";
import { privateSwapRpc, reviewedSwapEntries } from "@/constants/swapSubmission";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";
import type { FeePaymentTokenId } from "@/chrome/feePayment/tokens";
import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, HStack, Text, VStack } from "@chakra-ui/react";
import { ChevronDownIcon } from "@chakra-ui/icons";
import ChainIcon from "@/components/ChainIcon";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { ConfirmationScreen } from "@/components/ui";
import { FromAccountDisplay } from "@/components/FromAccountDisplay";
import { HardwareAccountSigningStatus } from "@/components/HardwareWallet/HardwareAccountSigningStatus";
import { useThemedToast } from "@/hooks/useThemedToast";
import { SwapPriceImpactNotice } from "../Swap/SwapPriceImpactNotice";
import { useImpactAcknowledgement } from "../Swap/useSwapPriceImpactDecision";
import { submitPreparedCalls, submittedActionId } from "../Swap/executePreparedSwap";
import { GroupReview, type RecipientStatus } from "./GroupReview";
import { GroupGas, type GroupFees } from "./GroupGas";
import { ReviewOverview } from "./ReviewOverview";
import { impact, totalGasUsd } from "./model";
import type { Review } from "./prepare";

export function ReviewScreen({ review, network, onBack, onDone, allowed,
  initialFeeToken, onMaxFeeChange, repricing }: {
  initialFeeToken?: FeePaymentTokenId;
  onMaxFeeChange?: (token: FeePaymentTokenId) => void;
  repricing?: boolean;
  review: Review;
  network: (id: number) => string;
  onBack: () => void;
  onDone: (txId?: string) => void;
  allowed: boolean;
}) {
  const { networksInfo } = useNetworks();
  const { groups, output, signer, expiresAt } = review;
  const single = groups.length === 1;
  const toast = useThemedToast();
  const breakdown = useRef<HTMLDivElement>(null);
  const [fees, setFees] = useState<Record<number, GroupFees>>({});
  const [recipients, setRecipients] = useState<Record<number, RecipientStatus>>({});
  const [progress, setProgress] = useState(0);
  const [expired, setExpired] = useState(Date.now() >= expiresAt);
  const [failure, setFailure] = useState("");
  const busy = !!repricing || (progress > 0 && !failure);
  const started = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const timer = output ? setTimeout(() => setExpired(true), Math.max(0, expiresAt - Date.now())) : undefined;
    return () => { mounted.current = false; clearTimeout(timer); };
  }, [expiresAt, output]);
  const onChange = useCallback((id: number, next: GroupFees) => {
    setFees((old) => ({ ...old, [id]: next }));
  }, []);
  const onRecipientChange = useCallback((id: number, status: RecipientStatus) => {
    setRecipients((old) => ({ ...old, [id]: status }));
  }, []);
  const legs = groups.flatMap((group) => group.legs);
  const count = groups.reduce((sum, group) => sum + (group.batchTx ? 1 : group.transactions.length), 0);
  const gasUsd = totalGasUsd(groups.map(group => fees[group.chainId]?.gasUsd));
  const pending = groups.find(group => recipients[group.chainId] === "consent");
  const showBreakdown = () => {
    const target = pending
      ? breakdown.current?.querySelector<HTMLElement>('[data-review-consent="' + pending.chainId + '"] input')
      : breakdown.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: pending ? "center" : "start" });
  };
  const worst = output ? Math.max(0, ...legs.map((leg) => impact(leg, leg.quote!.buyAmount, output) ?? 0)) : null;
  const decision = useImpactAcknowledgement(worst, JSON.stringify(review));
  const ready = !expired && allowed && !decision.blocked && groups.every(({ chainId }) =>
    fees[chainId]?.valid && (!review.recipient || recipients[chainId] === "ready"));
  const footerGroup = !single && output && walletBroadcastsSwap(signer.accountType)
    ? groups.find(group => privateSwapRpc(group.chainId, group.transactions)) : undefined;
  const gasEditor = (group: Review["groups"][number]) => (
    <GroupGas group={group} signer={signer} busy={!!progress || expired || !!repricing} single={single}
      initialFeeToken={initialFeeToken} onMaxFeeChange={onMaxFeeChange}
      onChange={onChange} onRefreshQuote={onBack} />
  );
  const submit = async () => {
    if (!ready || started.current || Date.now() >= expiresAt) return;
    if (groups.some(({ chainId }) => fees[chainId].expiresAt <= Date.now())) return;
    started.current = true;
    let txId: string | undefined;
    for (const [index, group] of groups.entries()) {
      if (!mounted.current) return;
      setProgress(index + 1);
      try {
        if (Date.now() >= expiresAt) throw Error("Quotes expired before submission.");
        const { gasEstimates, feePaymentRequestId, feePaymentToken, feePaymentQuoteId } = fees[group.chainId];
        const result = await submitPreparedCalls({
          ...group,
          transactions: feePaymentToken === "native" && walletBroadcastsSwap(signer.accountType) ? reviewedSwapEntries(group.transactions, group.chainId,
            getResolvedChainById(group.chainId, networksInfo)) : group.transactions,
          accountLock: signer, gasEstimates, feePaymentRequestId, feePaymentToken, feePaymentQuoteId,
        });
        if (!result?.success || result.error) throw Error(result?.error || "Submission could not be verified.");
        if (single) txId = submittedActionId(result);
      } catch (error) {
        if (mounted.current) setFailure(group.chainName + " · " + (error instanceof Error ? error.message : "Submission interrupted."));
        return;
      }
    }
    if (mounted.current) {
      toast({ title: "Submitted for processing", description: "Track each transaction in Activity.", status: "info" });
      onDone(txId);
    }
  };
  const notice = failure ? (
    <Box role="alert" fontSize="sm" overflowWrap="anywhere">
      <Text color="status.error.emphasis" fontWeight="600">{failure}</Text>
      <Text mt={1}>Stopped at network {progress} of {groups.length}. Check Activity before trying again.</Text>
    </Box>
  ) : repricing ? (
    <Text role="status" fontSize="xs">Updating MAX for the selected gas token…</Text>
  ) : busy ? (
    <Box role="status">
      <HardwareAccountSigningStatus accountType={signer.accountType} active />
      <Text fontSize="xs" color="fg.secondary">Keep this window open while submitting on {groups[progress - 1].chainName}.</Text>
    </Box>
  ) : !allowed ? (
    <Text fontSize="xs">Selection changed. Go back to review it again.</Text>
  ) : !expired && decision.requiresAcknowledgement ? (
    <SwapPriceImpactNotice priceImpact={worst} decision={decision} isSubmitting={false} />
  ) : null;
  return (
    <ConfirmationScreen
      title={output ? "Review swap" : "Review send"}
      onBack={failure ? () => onDone() : onBack}
      isBackDisabled={busy}
      sectionSpacing={single ? 1 : undefined}
      outcome={<ReviewOverview review={review} network={network} />}
      advancedLabel={single ? "Transactions" : "Transactions and gas"}
      advancedDetails={
        <VStack ref={breakdown} tabIndex={-1} align="stretch" spacing={2}>
          {!single && <Box>
            <Text as="h2" fontSize="md" fontWeight="700">
              {count} transactions
            </Text>
            <Text fontSize="xs" color="fg.secondary">
              Each can fail separately. Keep this window open.
            </Text>
          </Box>}
          {groups.map(group => (
            <VStack key={group.chainId} align="stretch" spacing={1}>
              <GroupReview group={group} review={review} fees={fees[group.chainId]}
                onRecipientChange={onRecipientChange} busy={busy || !!progress} />
              {!single && group !== footerGroup && gasEditor(group)}
            </VStack>
          ))}
          {single && count > 1 && fees[groups[0].chainId]?.feePaymentToken !== "token" && (
            <Text fontSize="xs" color="fg.secondary">{count} separate transactions. Each can fail independently.</Text>
          )}
        </VStack>
      }
      actionSummary={!failure && (single ? (
        <VStack align="stretch" spacing={2}>
          {pending && <Button size="xs" variant="ghost" color="status.warning.emphasis" onClick={showBreakdown}>
            Check recipient on {pending.chainName}
          </Button>}
          {gasEditor(groups[0])}
        </VStack>
      ) : (
        <VStack align="stretch" spacing={1}>
          <HStack minW={0} justify="space-between" spacing={3}>
            <Text fontSize="xs" fontWeight="600" color="fg.secondary" flexShrink={0}>Signing with</Text>
            <FromAccountDisplay chainId={groups[0].chainId} address={signer.fromAddress} />
          </HStack>
          {footerGroup && gasEditor(footerGroup)}
          {!busy && <Button size="sm" variant="ghost" px={0} minH="32px" h="auto" fontSize="xs"
            onClick={showBreakdown} justifyContent="space-between" rightIcon={<ChevronDownIcon boxSize={4} />}>
            <Text as="span" color={pending ? "status.warning.emphasis" : "fg.secondary"} textAlign="left"
              overflowWrap="anywhere" whiteSpace="normal" mr={2}>
              {pending ? "Check recipient on " + pending.chainName : "Estimated gas"}
            </Text>
            <HStack as="span" ml="auto" spacing={2}>
              {!pending && <HStack as="span" spacing={-1} aria-hidden>
                {groups.slice(0, 3).map(group => (
                  <ChainIcon key={group.chainId} chainId={group.chainId} chainName={group.chainName} size="16px" withChip />
                ))}
              </HStack>}
              {!pending && <Text as="span">{gasUsd == null ? "View fees" : (gasUsd >= 0.01 ? "~" : "") + formatUsd(gasUsd)}</Text>}
            </HStack>
          </Button>}
        </VStack>
      ))}
      actionNotice={notice}
      rejectAction={!busy && !failure && !expired && <Button variant="secondary" onClick={onBack}>Edit</Button>}
      confirmAction={failure ? <Button variant="brand" onClick={() => onDone()}>View Activity</Button> :
        expired && !busy ? <Button variant="brand" onClick={onBack}>Refresh quotes</Button> :
        <Button variant="brand" onClick={submit} isDisabled={!ready || busy} isLoading={busy}
          loadingText={repricing ? "Updating amounts…" : "Submitting " + progress + " of " + groups.length}>
          {output ? "Confirm swap" : "Confirm send"}
        </Button>}
    />
  );
}
