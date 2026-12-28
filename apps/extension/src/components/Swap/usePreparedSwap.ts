import { reviewedSwapEntries } from "@/constants/swapSubmission";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";
import { applyNativeMax } from "./nativeMax";
import type { FeePaymentTokenId } from "@/chrome/feePayment/tokens";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatUnits } from "viem";
import { useSwapPriceImpactDecision } from "./useSwapPriceImpactDecision";
import type { GasEstimate } from "@/chrome/gasEstimation";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { SwapQuoteResponse, TokenInfo } from "@/chrome/swapApi";
import { useThemedToast } from "@/hooks/useThemedToast";
import type { PreparedSwapTxEntry } from "./swapViewTypes";
import { executePreparedSwap } from "./executePreparedSwap";
import { prepareBridgeSwap } from "./prepareBridgeSwap";
import { prepareSameChainSwap } from "./prepareSameChainSwap";
import { createBunkerSwapRequest, createSafeSwapProposal } from "./safeSwapProposal";
import { getSwapSubmissionKind, walletBroadcastsSwap } from "./swapSubmissionModel";
import type {
  PreparedAccountLock,
  PreparedDelegation,
  SwapAccountType,
} from "./swapViewTypes";

interface UsePreparedSwapOptions {
  rescueRecipient?: string;
  sellToken: PortfolioToken | null;
  buyTokenInfo: TokenInfo | null;
  buyTokenAddress: string;
  buyTokenLogoURI?: string;
  buyTokenPriceUsd: number;
  sellTokenAmount: string;
  nativeMax: boolean;
  quote: SwapQuoteResponse | null;
  isBridge: boolean;
  fromAddress: string;
  accountId?: string;
  accountType: SwapAccountType;
  sellChainId: number;
  buyChainId: number;
  chainName: string;
  resolvedBuyChainName: string;
  slippageBps: number;
  onSwapInitiated: (txId?: string) => void;
  onSafeProposalCreated?: (proposalId: string) => void;
}

export function usePreparedSwap(options: UsePreparedSwapOptions) {
  const toast = useThemedToast();
  const submittingRef = useRef(false);
  const activeRequestRef = useRef<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [entries, setPreparedTransactions] = useState<
    PreparedSwapTxEntry[] | null
  >(null);
  const { networksInfo } = useNetworks();
  const preparedTransactions = useMemo(() => entries && !options.rescueRecipient &&
    walletBroadcastsSwap(options.accountType)
    ? reviewedSwapEntries(entries, options.sellChainId, getResolvedChainById(options.sellChainId, networksInfo))
    : entries, [entries, options.sellChainId, options.accountType, options.rescueRecipient, networksInfo]);
  const [preparedBatchTx, setPreparedBatchTx] = useState<{
    to: string;
    data: string;
    value: string;
  } | null>(null);
  const [preparedAccountLock, setPreparedAccountLock] =
    useState<PreparedAccountLock | null>(null);
  const [prepared7702, setPrepared7702] =
    useState<PreparedDelegation | null>(null);
  const [preparedQuote, setPreparedQuote] =
    useState<SwapQuoteResponse | null>(null);
  // A refreshed quote needs fresh authorization but keeps the user’s annotation.
  const [noteRequestId, setNoteRequestId] = useState<string>();
  const [preparedRequestId, setPreparedRequestId] = useState<string | null>(null);
  const [swapGasEstimates, setSwapGasEstimates] =
    useState<GasEstimate[] | null>(null);
  const [swapGasValid, setSwapGasValid] = useState(true);

  const deadline = preparedTransactions?.reduce(
    (earliest, entry) => Math.min(earliest, entry.reviewExpiresAt ?? Infinity), Infinity,
  ) ?? Infinity;
  const [expiredId, setExpiredId] = useState<string | null>(null);
  useEffect(() => {
    if (!showConfirmation || !preparedRequestId || !Number.isFinite(deadline) || options.rescueRecipient) return;
    const timer = setTimeout(() => setExpiredId(preparedRequestId), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [showConfirmation, preparedRequestId, deadline, options.rescueRecipient]);

  const preparedSellAmount = preparedQuote && options.sellToken
    ? formatUnits(BigInt(preparedQuote.sellAmount), options.sellToken.decimals)
    : "0";
  const preparedSellUsd = Number(preparedSellAmount) * (options.sellToken?.priceUsd ?? 0);
  const impactReview = useSwapPriceImpactDecision({
    inputUsd: preparedSellUsd,
    quote: preparedQuote, sellChainId: options.sellChainId, buyChainId: options.buyChainId,
    outputAmount: preparedQuote?.buyAmount,
    buyTokenDecimals: options.buyTokenInfo?.decimals,
    buyTokenPriceUsd: options.buyTokenPriceUsd,
    quoteLoading: false,
    reviewContext: [preparedRequestId, preparedQuote, options.accountId,
      options.accountType, options.fromAddress, options.sellChainId, options.buyChainId],
  });
  const impactBlockedRef = useRef(impactReview.decision.blocked);
  impactBlockedRef.current = impactReview.decision.blocked;

  const [initialFeeToken, setInitialFeeToken] = useState<FeePaymentTokenId>("native");
  const stagePlan = async (feeToken: FeePaymentTokenId = "native") => {
    if (submittingRef.current) return;
    const { sellToken, buyTokenInfo } = options;
    if (!sellToken || !buyTokenInfo) return;
    const submissionKind = getSwapSubmissionKind(
      options.accountType,
      options.isBridge,
    );
    if (submissionKind === "unsupported") {
      toast({
        title: options.accountType === "gridplus" ? "GridPlus swaps unavailable" : (options.accountType === "safe" || options.accountType === "safeBunker")
          ? "Safe bridge unavailable" : "View-only account",
        description: options.accountType === "gridplus" ? "Swaps and bridges are disabled in this build." : (options.accountType === "safe" || options.accountType === "safeBunker")
          ? "Safe swaps currently stay on one network."
          : "Impersonator accounts cannot send transactions",
        status: "error", duration: 3000,
      });
      return;
    }
    if (!options.isBridge && !options.quote) return;

    submittingRef.current = true;
    activeRequestRef.current = null;
    setIsSubmitting(true);
    try {
      const common = {
        ...(options.rescueRecipient && { rescueRecipient: options.rescueRecipient, deferBatch: true }),
        sellToken,
        buyTokenInfo,
        buyTokenAddress: options.buyTokenAddress,
        buyTokenLogoURI: options.buyTokenLogoURI,
        fromAddress: options.fromAddress,
        accountId: options.accountId,
        accountType: options.accountType,
        slippageBps: options.slippageBps,
        toast,
      };
      const build = (sellTokenAmount: string) => options.isBridge
        ? prepareBridgeSwap({
            ...common, sellTokenAmount,
            sellChainId: options.sellChainId,
            buyChainId: options.buyChainId,
            resolvedBuyChainName: options.resolvedBuyChainName,
          })
        : prepareSameChainSwap({
            ...common, sellTokenAmount,
            chainId: options.sellChainId,
          });
      const reviewLimit = Date.now() + 90_000;
      let plan = await build(options.sellTokenAmount);
      if (plan && options.nativeMax && submissionKind === "walletExecution" && !options.rescueRecipient) {
        plan = await applyNativeMax(plan, options.sellTokenAmount, sellToken.decimals, feeToken === "native", build);
      }
      if (!plan) {
        setShowConfirmation(false);
        return;
      }

      setSwapGasEstimates(null);
      setSwapGasValid(true);
      setInitialFeeToken(feeToken);
      const { expiresAt, quote, transactions } = plan;
      const deadline = Math.min(reviewLimit, expiresAt ?? Infinity,
        ...transactions.map(entry => entry.reviewExpiresAt ?? Infinity));
      if (!Number.isSafeInteger(deadline) || deadline <= Date.now()) throw Error("Quote expired. Refresh the quote.");
      setPreparedTransactions(transactions.map(entry => ({
        ...entry,
        reviewExpiresAt: deadline,
        ...((options.accountType === "seedPhrase" || options.accountType === "privateKey") && entry.swapMeta && !options.rescueRecipient && { refillRetry: {
          sell: sellToken.contractAddress, sellDecimals: sellToken.decimals, amount: quote.sellAmount,
          buy: options.buyTokenAddress, buyDecimals: buyTokenInfo.decimals, slippageBps: options.slippageBps,
        }}),
      })));
      setPreparedBatchTx(plan.batchTx);
      setPreparedAccountLock(
        options.accountId
          ? { accountId: options.accountId, fromAddress: options.fromAddress }
          : null,
      );
      setPrepared7702(plan.delegation);
      setPreparedQuote(plan.quote);
      const requestId = crypto.randomUUID();
      if (submissionKind === "bunkerExecution") {
        if (!options.accountId) throw new Error("Bunker swap account unavailable");
        await createBunkerSwapRequest({ safeAccountId: options.accountId,
          chainId: options.sellChainId, transactions: plan.transactions,
          swapContext: { reviewExpiresAt: deadline, slippageBps: options.slippageBps,
            sell: { address: sellToken.contractAddress, name: sellToken.name, symbol: sellToken.symbol, decimals: sellToken.decimals,
              amount: plan.quote.sellAmount, priceUsd: sellToken.priceUsd || 0, logo: sellToken.logoUrl || null },
            buy: { address: options.buyTokenAddress, name: buyTokenInfo.name, symbol: buyTokenInfo.symbol, decimals: buyTokenInfo.decimals,
              amount: plan.quote.buyAmount, priceUsd: options.buyTokenPriceUsd || 0, logo: options.buyTokenLogoURI || null } } }, requestId);
      }
      activeRequestRef.current = requestId;
      if (!showConfirmation) setNoteRequestId(requestId);
      setPreparedRequestId(requestId);
      setShowConfirmation(true);
    } catch (error) {
      setShowConfirmation(false);
      toast({
        title: "Error",
        description:
          error instanceof Error ? error.message : "Swap failed",
        status: "error",
        duration: 3000,
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const confirm = async (
    feePaymentToken: "native" | `0x${string}`,
    feePaymentQuoteId: string | null,
    gasTankQuoteId?:string,
  ) => {
    if (submittingRef.current || !preparedTransactions?.length || !preparedRequestId ||
      activeRequestRef.current !== preparedRequestId || impactBlockedRef.current) return;
    if (options.rescueRecipient || preparedTransactions.some(entry => entry.rescueOutput) || options.accountType === "safeBunker") return; // These reviews own signing and submission.
    // Timers can be delayed in a background tab.
    if (Date.now() >= deadline || expiredId === preparedRequestId) {
      setExpiredId(preparedRequestId);
      return;
    }
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (getSwapSubmissionKind(options.accountType, options.isBridge) === "safeProposal") {
        if (!preparedAccountLock || !options.onSafeProposalCreated) {
          throw new Error("Safe swap request routing is unavailable");
        }
        const proposalId = await createSafeSwapProposal({
          safeAccountId: preparedAccountLock.accountId,
          chainId: preparedTransactions[0].tx.chainId,
          transactions: preparedTransactions,
        });
        activeRequestRef.current = null;
        options.onSafeProposalCreated(proposalId);
        return;
      }

      const submitted = await executePreparedSwap({
        transactions: preparedTransactions,
        batchTx: preparedBatchTx,
        delegation: prepared7702,
        accountLock: preparedAccountLock,
        gasEstimates: swapGasEstimates,
        feePaymentRequestId: preparedRequestId,
        noteRequestId,
        feePaymentToken: feePaymentToken === "native" ? "native" : "token",
        feePaymentQuoteId, gasTankQuoteId,
        chainId: options.sellChainId,
        chainName: options.chainName,
        toast,
      });
      if (submitted) {
        activeRequestRef.current = null;
        options.onSwapInitiated(submitted.txId);
      }
    } catch (error) {
      toast({ title: "Error", description: error instanceof Error ? error.message : "Swap failed",
        status: "error", duration: 3000 });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const cancel = () => {
    activeRequestRef.current = null;
    setShowConfirmation(false);
    setPreparedTransactions(null);
    setPreparedBatchTx(null);
    setPreparedAccountLock(null);
    setPrepared7702(null);
    setPreparedQuote(null);
    setPreparedRequestId(null);
    setSwapGasEstimates(null);
    setSwapGasValid(true);
  };

  return {
    isSubmitting,
    quoteExpired: !isSubmitting && !!preparedRequestId && !options.rescueRecipient &&
      (expiredId === preparedRequestId || Date.now() >= deadline),
    repricing: isSubmitting && showConfirmation && !activeRequestRef.current,
    showConfirmation,
    preparedTransactions,
    preparedBatchTx,
    prepared7702,
    preparedQuote,
    preparedSellAmount,
    preparedSellUsd,
    impactReview,
    preparedRequestId,
    noteRequestId,
    swapGasValid,
    setSwapGasEstimates,
    setSwapGasValid,
    initialFeeToken,
    stagePlan,
    confirm,
    cancel,
  };
}
