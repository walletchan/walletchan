import { WALLETCHAN_OFFICIAL_DELEGATE } from "@/chrome/feePayment/constants";
import { useLayoutEffect, useMemo, useState } from "react";
import { Text } from "@chakra-ui/react";
import type { GasEstimate } from "@/chrome/gasEstimation";
import { omitOuterValueForEip7702 } from "@/chrome/batchTxHandlers";
import type { FeePaymentTokenId } from "@/chrome/feePayment/tokens";
import type { FeePaymentQuoteSummary } from "@/components/FeePaymentSelector";
import type { NativeFeePaymentSummary } from "@/components/feePaymentUi";
import MultiTxGasEstimateDisplay from "@/components/MultiTxGasEstimateDisplay";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";
import { swapFeeRpc } from "../Swap/SwapSubmissionRoute";
import { SwapDecisionSummary } from "../Swap/SwapDecisionSummary";
import { units, type Group } from "./model";
import type { Signer } from "./prepare";

export type GroupFees = {
  valid: boolean;
  gasUsd: number | null;
  gasEstimates: GasEstimate[] | null;
  feePaymentRequestId: string;
  feePaymentToken: "native" | "token";
  feePaymentQuoteId: string | null;
  expiresAt: number;
  needsAuthorization: boolean;
};

export function reviewDelegate(delegation: Group["delegation"], fees?: GroupFees | null) {
  if (fees?.feePaymentToken === "token") {
    return fees.needsAuthorization ? WALLETCHAN_OFFICIAL_DELEGATE : undefined;
  }
  return delegation?.needsAuth ? delegation.delegate : undefined;
}

export function GroupGas({ group, signer, busy, single, onChange, onRefreshQuote, initialFeeToken, onMaxFeeChange }: {
  initialFeeToken?: FeePaymentTokenId;
  onMaxFeeChange?: (token: FeePaymentTokenId) => void;
  group: Group;
  signer: Signer;
  busy: boolean;
  single: boolean;
  onChange: (id: number, fees: GroupFees) => void;
  onRefreshQuote: () => void;
}) {
  const { chainId, batchTx, delegation, transactions, legs } = group;
  const { networksInfo } = useNetworks();
  const [requestId] = useState(() => crypto.randomUUID());
  const [token, setToken] = useState<FeePaymentTokenId>(initialFeeToken ?? "native");
  const [quote, setQuote] = useState<FeePaymentQuoteSummary | null>(null);
  const [valid, setValid] = useState(false);
  const [estimates, setEstimates] = useState<GasEstimate[] | null>(null);
  const [summary, setSummary] = useState<NativeFeePaymentSummary | null>(null);
  const delegate = reviewDelegate(delegation);
  const gasCalls = useMemo(() => transactions.map(({ tx, origin }) => ({ tx, label: origin })), [transactions]);
  const wrapped = useMemo(() => batchTx ? {
    tx: { ...(delegation ? omitOuterValueForEip7702(batchTx) : batchTx), from: signer.fromAddress, chainId },
    label: "Batch transaction",
  } : undefined, [batchTx, chainId, delegation, signer.fromAddress]);

  const native = token === "native";
  const feeRpc = native && swapFeeRpc(chainId, signer.accountType, transactions, busy);
  const local = signer.accountType === "privateKey" || signer.accountType === "seedPhrase";
  const value = transactions.reduce((sum, { tx }) => sum + BigInt(tx.value), 0n);
  const insufficient = native && local && estimates && estimates.length > 0 &&
    value + estimates.reduce((sum, e) => sum + BigInt(e.gasLimit) * BigInt(e.maxFeePerGas), 0n)
      > BigInt(estimates[0].accountBalance);
  // The paymaster checks the fee alone. Reserve it alongside any debit of the same token.
  const feeInput = quote && legs.find(({ token }) =>
    token.contractAddress.toLowerCase() === quote.tokenAddress.toLowerCase());
  const shortfall = quote && feeInput && quote.sufficientBalance &&
    units(feeInput.amount, feeInput.token.decimals) + BigInt(quote.maximumTokenCost) > BigInt(quote.tokenBalance);
  const ready = native
    ? valid && !insufficient && (!local || estimates?.length === (batchTx ? 1 : transactions.length))
    : !!quote?.quoteId && quote.tokenId === token && quote.sufficientBalance && !shortfall;
  useLayoutEffect(() => {
    onChange(chainId, {
      valid: ready,
      gasUsd: valid ? summary?.estimatedUsd ?? null : null,
      gasEstimates: native ? estimates : null,
      feePaymentRequestId: requestId,
      feePaymentToken: native ? "native" : "token",
      feePaymentQuoteId: quote?.quoteId ?? null,
      expiresAt: quote?.expiresAt ?? Infinity,
      needsAuthorization: !!quote?.needsAuthorization,
    });
  }, [chainId, ready, valid, summary, native, estimates, requestId, quote, onChange]);

  return (
    <>
      {single ? (
        <SwapDecisionSummary
          feeRpc={feeRpc} requestId={requestId} transactions={gasCalls} chainId={chainId} {...signer}
          isBatched={!!batchTx} batchedTx={wrapped?.tx} eip7702Delegate={delegate}
          disabled={busy} onRefreshQuote={onRefreshQuote}
          feePaymentToken={token} feePaymentQuote={quote}
          onFeePaymentTokenChange={(next) => {
            if (next === token) return;
            if (onMaxFeeChange && (next === "native") !== native) {
              onMaxFeeChange(next);
              return;
            }
            setToken(next);
            setQuote(null);
            setValid(false);
            setEstimates(null);
          }}
          onFeePaymentQuoteChange={setQuote}
          onGasEstimates={setEstimates} onValidityChange={setValid}
        />
      ) : (
        <MultiTxGasEstimateDisplay feeRpc={feeRpc} transactions={gasCalls} batchedTx={wrapped} isNonAtomic={!batchTx}
          accountType={signer.accountType} eip7702Delegate={delegate} isReadOnly={busy}
          onValidityChange={setValid} onGasEstimates={setEstimates} onFeeSummaryChange={setSummary} />
      )}
      {(insufficient || shortfall) && (
        <Text fontSize="xs" color="status.error.emphasis">
          Leave more {native ? getResolvedChainById(chainId, networksInfo)?.nativeCurrency.symbol : quote?.tokenSymbol} for gas.
        </Text>
      )}
    </>
  );
}
