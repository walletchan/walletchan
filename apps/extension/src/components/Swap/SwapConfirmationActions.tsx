import { useState } from "react";
import { useGroupRefill } from "../GasTank/useGroupRefill";
import { FeeFundingContext } from "../FeePayment/FeePaymentSelector";
import { supportsEoa7702Execution } from "@/chrome/hardware/accountCapabilities";
import { Button, Text } from "@chakra-ui/react";
import type { Dispatch, SetStateAction } from "react";
import { HardwareAccountSigningStatus } from "@/components/HardwareWallet/HardwareAccountSigningStatus";
import { StickyActionBar, SubmissionStatus } from "@/components/ui";
import type { FeePaymentQuoteSummary } from "@/components/FeePaymentSelector";
import { SwapPriceImpactNotice } from "./SwapPriceImpactNotice";
import { SwapDecisionSummary } from "./SwapDecisionSummary";
import type { SwapConfirmationProps } from "./swapViewTypes";

type Props = Pick<SwapConfirmationProps,
  "submissionError" | "transactions" | "refillDelegation" | "requestId" | "repricing" | "isSubmitting" | "onRefreshQuote" | "fromAddress" | "accountId" |
  "chainId" | "isBatched" | "eip7702Delegate" | "onGasEstimates" |
  "onValidityChange" | "impactReview" | "onConfirm" | "isConfirmDisabled" | "onCancel"
> & {
  feeRpc?: React.ReactNode;
  accountType: Exclude<SwapConfirmationProps["accountType"], "safeBunker">;
  isNativeGasValid: boolean; isBridge: boolean; titleLabel: string;
  gasTransactions: Array<{ tx: { from: string; to: string; data: string; value: string; chainId: number }; label: string }>;
  gasBatchedTx?: { tx: { from: string; to: string; data: string; value: string; chainId: number }; label: string };
  feePaymentToken: "native" | `0x${string}`; feePaymentQuote: FeePaymentQuoteSummary | null;
  setFeePaymentToken: (token: "native" | `0x${string}`) => void;
  setFeePaymentQuote: Dispatch<SetStateAction<FeePaymentQuoteSummary | null>>;
};
export function SwapConfirmationActions({
  feeRpc, submissionError, transactions, refillDelegation, requestId, isSubmitting, repricing, onRefreshQuote, gasTransactions, fromAddress,
  accountId, accountType, chainId, isBatched, gasBatchedTx,
  eip7702Delegate, feePaymentToken, feePaymentQuote, setFeePaymentToken, setFeePaymentQuote,
  onGasEstimates, onValidityChange, impactReview, isBridge, onConfirm,
  isConfirmDisabled, isNativeGasValid, onCancel, titleLabel,
}: Props) {
  const [estimates, setEstimates] = useState<import("@/chrome/gas/types").GasEstimate[] | null>(null);
  const refill = useGroupRefill(requestId, accountId, fromAddress, chainId,
    accountId && refillDelegation !== undefined ? {kind:"swap",entries:transactions,accountId,from:fromAddress,chainId,
      delegation:refillDelegation ?? undefined, sequential:!isBatched && transactions.length > 1} : undefined,
    estimates, feePaymentToken, (accountType !== "seedPhrase" && accountType !== "privateKey") || !!repricing, accountType);
  return (
    <StickyActionBar
      notice={<>
        {submissionError && <Text role="alert" fontSize="sm" color="status.error.emphasis">{submissionError}</Text>}
        <HardwareAccountSigningStatus accountType={accountType} active={isSubmitting && !repricing} />
        <SwapPriceImpactNotice {...impactReview} isSubmitting={isSubmitting} />
      </>}
      summary={accountType === "safe" ? undefined : <FeeFundingContext.Provider value={refill.funding}><SwapDecisionSummary
        requestId={requestId} disabled={isSubmitting} onRefreshQuote={onRefreshQuote}
        feeRpc={feeRpc} transactions={gasTransactions}
        fromAddress={fromAddress}
        accountId={accountId}
        accountType={accountType}
        chainId={chainId}
        isBatched={isBatched}
        batchedTx={gasBatchedTx?.tx}
        eip7702Delegate={eip7702Delegate}
        feePaymentToken={feePaymentToken}
        feePaymentQuote={feePaymentQuote}
        onFeePaymentTokenChange={setFeePaymentToken}
        onFeePaymentQuoteChange={setFeePaymentQuote}
        onGasEstimates={
            !isBatched || eip7702Delegate || supportsEoa7702Execution(accountType)
              ? values => { setEstimates(values); onGasEstimates?.(values); }
              : undefined
          }
        onValidityChange={
            !isBatched || eip7702Delegate || supportsEoa7702Execution(accountType)
              ? onValidityChange
              : undefined
          }
      /></FeeFundingContext.Provider>}
      primaryAction={submissionError ? (
        <Button variant="brand" onClick={onRefreshQuote}>Refresh quote</Button>
      ) : isSubmitting ? (
        <SubmissionStatus>
          {repricing ? "Updating MAX…" : accountType === "safe" ? "Creating proposal..." : isBridge ? "Bridging..." : "Submitting swap..."}
        </SubmissionStatus>
      ) : (
        <Button
          variant="brand"
          onClick={() => onConfirm(feePaymentToken, feePaymentQuote?.quoteId ?? null, refill.quoteId)}
          isDisabled={
            refill.blocked || isConfirmDisabled || impactReview.decision.blocked ||
            (feePaymentToken === "native" && !isNativeGasValid) ||
            (feePaymentToken !== "native" && !feePaymentQuote?.quoteId)
          }
        >
          {titleLabel}
        </Button>
      )}
      secondaryAction={isSubmitting ? undefined : (
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
      )}
    />
  );
}
