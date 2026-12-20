import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, Text, VStack } from "@chakra-ui/react";
import { formatUnits, getAddress } from "viem";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "@/components/ui";
import { FromAccountDisplay } from "@/components/FromAccountDisplay";
import { HardwareAccountSigningStatus } from "@/components/HardwareWallet/HardwareAccountSigningStatus";
import { useThemedToast } from "@/hooks/useThemedToast";
import { SwapPriceImpactNotice } from "../Swap/SwapPriceImpactNotice";
import { useImpactAcknowledgement } from "../Swap/useSwapPriceImpactDecision";
import { submitPreparedCalls } from "../Swap/executePreparedSwap";
import { GroupReview, type GroupFees } from "./GroupReview";
import { impact, totalOutput } from "./model";
import type { Review } from "./prepare";

export function ReviewScreen({ review, network, onBack, onDone, allowed }: {
  review: Review;
  network: (id: number) => string;
  onBack: () => void;
  onDone: () => void;
  allowed: boolean;
}) {
  const { groups, output, recipient, signer, expiresAt } = review;
  const toast = useThemedToast();
  const [fees, setFees] = useState<Record<number, GroupFees>>({});
  const [progress, setProgress] = useState(0);
  const [expired, setExpired] = useState(Date.now() >= expiresAt);
  const [failure, setFailure] = useState("");
  const busy = progress > 0 && !failure;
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
  const legs = groups.flatMap((group) => group.legs);
  const quotes = legs.flatMap((leg) => leg.quote ?? []);
  const count = groups.reduce((sum, group) => sum + (group.batchTx ? 1 : group.transactions.length), 0);
  const worst = output ? Math.max(0, ...legs.map((leg) => impact(leg, leg.quote!.buyAmount, output) ?? 0)) : null;
  const decision = useImpactAcknowledgement(worst, JSON.stringify(review));
  const ready = !expired && allowed && !decision.blocked && groups.every((group) => fees[group.chainId]?.valid);
  const submit = async () => {
    if (!ready || started.current || Date.now() >= expiresAt) return;
    started.current = true;
    for (const [index, group] of groups.entries()) {
      if (!mounted.current) return;
      setProgress(index + 1);
      try {
        if (Date.now() >= expiresAt) throw Error("Quotes expired before submission.");
        const result = await submitPreparedCalls({
          ...group, gasEstimates: fees[group.chainId].estimates, accountLock: signer,
          feePaymentRequestId: "", feePaymentToken: "native", feePaymentQuoteId: null,
        });
        if (!result?.success || result.error) throw Error(result?.error || "Submission could not be verified.");
      } catch (error) {
        if (mounted.current) setFailure(group.chainName + " · " + (error instanceof Error ? error.message : "Submission interrupted."));
        return;
      }
    }
    if (mounted.current) {
      toast({ title: "Submitted for processing", description: "Track each transaction in Activity.", status: "info" });
      onDone();
    }
  };
  return (
    <AppScreen>
      <AppHeader title={output ? "Review swap" : "Review send"} onBack={failure ? onDone : onBack}
        isBackDisabled={busy} trailing={<FromAccountDisplay chainId={groups[0].chainId} address={signer.fromAddress} />} />
      <ScreenBody pt={3} pb={4}>
        <VStack align="stretch" spacing={3}>
          <Box bg="surface.raised" p={3} borderRadius="lg" overflowWrap="anywhere">
            <Text fontSize="xs" color="fg.secondary">{output ? "Estimated on " + network(output.chainId) : "Send " + legs.length + " tokens to"}</Text>
            {output ? <>
              <Text fontWeight="700" fontSize="lg">{formatUnits(BigInt(totalOutput(quotes)), output.info.decimals)} {output.info.symbol}</Text>
              <Text fontSize="xs" color="fg.secondary">
                {quotes.every((quote) => BigInt(quote.minBuyAmount) > 0n)
                  ? "Minimum " + formatUnits(quotes.reduce((sum, q) => sum + BigInt(q.minBuyAmount), 0n),
                      output.info.decimals) + " " + output.info.symbol + " if all routes settle"
                  : "Minimum unavailable for one or more routes"}
              </Text>
            </> : <Text fontSize="sm" fontFamily="mono">{getAddress(recipient!)}</Text>}
          </Box>
          {count > 1 && <Text fontSize="xs" color="fg.secondary">
            {count} transactions · Each can succeed or fail separately. Keep this window open during submission.
          </Text>}
          {groups.map((group) => <GroupReview key={group.chainId} group={group} review={review}
            onChange={onChange} busy={!!progress} />)}
        </VStack>
      </ScreenBody>
      <StickyActionBar notice={failure ? (
        <Text fontSize="sm" role="alert">{failure} Stopped at network {progress} of {groups.length}. Check Activity before trying again.</Text>
      ) : <>
        <HardwareAccountSigningStatus accountType={signer.accountType} active={busy} />
        {!busy && !allowed && <Text fontSize="xs">Selection changed. Go back to review it again.</Text>}
        {!expired && <SwapPriceImpactNotice priceImpact={worst} decision={decision} isSubmitting={busy} />}
      </>} primaryAction={failure ? <Button variant="brand" onClick={onDone}>View Activity</Button> :
        expired && !busy ? <Button variant="brand" onClick={onBack}>Refresh quotes</Button> :
        <Button variant="brand" onClick={submit} isDisabled={!ready || busy} isLoading={busy}
          loadingText={"Submitting " + progress + " of " + groups.length}>
          {output ? "Confirm swap" : "Confirm send"}
        </Button>} />
    </AppScreen>
  );
}
