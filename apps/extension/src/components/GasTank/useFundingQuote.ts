import { useThemedToast } from "@/hooks/useThemedToast";
import { useEffect, useRef, useState } from "react";
import { formatUnits, parseUnits } from "viem";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { DirectSigningAccount } from "@/chrome/accounts/accountTypePolicy";
import type { GasEstimate } from "@/chrome/gasEstimation";
import type { SwapQuoteResponse } from "@/chrome/swapApi";
import type { PreparedSwapTxEntry } from "../Swap/swapViewTypes";
import { buildSwapBatchPlan } from "../Swap/swapBatchPlan";
import { isHardwareAccountType } from "@/chrome/hardware/accountCapabilities";
import { applyNativeMax } from "../Swap/nativeMax";
import { useSwapSlippage } from "../Swap/useSwapSlippage";

export type FundingQuote = Awaited<ReturnType<typeof buildSwapBatchPlan>> & {
  id: string; amount: string; entries: PreparedSwapTxEntry[]; minimum: string; output: string;
  expiresAt: number; kind: "direct" | "swap" | "bridge"; estimatedTime?: number;
  firmQuote?: SwapQuoteResponse;
};
export type Submitted = (quote?: FundingQuote, owner?: DirectSigningAccount, asset?: PortfolioToken) => void;

export function useFundingQuote(accountId: string, owner: DirectSigningAccount | null, asset: PortfolioToken,
  amount: string, max: boolean, submitted: Submitted, tankId?: string) {
  const { slippageBps } = useSwapSlippage();
  const { chainId, contractAddress: token, symbol, decimals, logoUrl } = asset;
  const payerId = owner?.id;
  const from = owner?.address;
  const accountType = owner?.type;
  const [retry, refresh] = useState(0);
  const toast = useThemedToast();
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const [result, setResult] = useState<{ key: string; quote?: FundingQuote; error?: string; submissionError?: string }>();
  const key = JSON.stringify([tankId, accountId, payerId, from, chainId, token, symbol, decimals, amount, max, slippageBps, retry]);
  const state = result?.key === key ? result : undefined;
  const quote = state?.quote;
  const submissionError = state?.submissionError;
  useEffect(() => {
    setResult(undefined);
    if (!amount || !payerId || !from || !accountType) return;
    let current = true;
    let expiry: ReturnType<typeof setTimeout>;
    const build = async (value: string) => {
      if (!current) return null;
      const units = parseUnits(value, decimals).toString();
      const response = await chrome.runtime.sendMessage({ type: "gasTankFunding", action: "quote",
        tankId, accountId, payerId, from, input: { amount: units, chainId, token, symbol, decimals, slippageBps, logoUrl } });
      if (!response?.success) {
        if (current) setResult({key,error:response?.error ?? "Couldn’t quote this top up."});
        return null;
      }
      if (!current) return null;
      const transactions = response.entries as PreparedSwapTxEntry[];
      const plan = isHardwareAccountType(accountType) ? { batchTx: null, delegation: null }
        : await buildSwapBatchPlan({ transactions, accountType, accountId: payerId, chainId, fromAddress: from });
      return { quote: { ...response, amount: units, ...plan } as FundingQuote, transactions, ...plan };
    };
    const timer = setTimeout(async () => {
      try {
        const value = formatUnits(BigInt(amount), decimals);
        let plan = await build(value);
        if (plan && current && max && token === "native") plan = await applyNativeMax(plan, value, decimals, true, build);
        if (!current || !plan) return;
        const quote = plan.quote;
        setResult({ key, quote });
        expiry = setTimeout(() => {
          if (!busy.current) setResult(previous => previous?.submissionError || previous?.error
            ? previous : { key, error: "Quote expired." });
        }, Math.max(0, quote.expiresAt - Date.now()));
      } catch {
        if (current) setResult({ key, error: "Couldn’t verify this top up. Try another token or refresh the quote." });
      }
    }, 350);
    return () => { current = false; clearTimeout(timer); clearTimeout(expiry); };
  }, [key, amount, max, tankId, accountId, payerId, from, chainId, token, symbol, decimals, slippageBps, logoUrl, accountType]);

  async function confirm(feeToken: string, quoteId: string | null, gas?: GasEstimate[]) {
    if (!owner || !quote || submissionError || Date.now() >= quote.expiresAt || busy.current) return;
    // The review can have a different live balance, tier or custom gas limit
    // from MAX sizing. Never silently change an already reviewed transfer.
    if (feeToken === "native" && token === "native" && gas?.length && !gas.some(g => g.estimationFailed)) {
      const debit = quote.entries.reduce((sum, entry) => sum + BigInt(entry.tx.value), 0n);
      const cost = gas.reduce((sum, g) => sum + BigInt(g.gasLimit) * BigInt(g.maxFeePerGas), 0n);
      if (debit + cost > BigInt(gas[0].accountBalance)) {
        setResult({ key, quote, submissionError: "Insufficient funds for the amount and network fee. Refresh the quote or lower the amount." });
        return;
      }
    }
    busy.current = true;
    setSending(true);
    try {
      const response = await chrome.runtime.sendMessage({ type: "gasTankFunding", action: "confirm",
        accountId, payerId, from, chainId, token, amount: quote.amount, id: quote.id,
        output: quote.output, minimum: quote.minimum, feeToken, quoteId,
        batched: !!quote.batchTx, reviewedDelegation: quote.delegation,
        gas: gas?.map(({gasLimit,maxFeePerGas,maxPriorityFeePerGas}) => ({gasLimit,maxFeePerGas,maxPriorityFeePerGas})) });
      if (response?.success && response.error) {
        const approvalOnly = response.txIds?.length === 1 && quote.entries.length > 1 &&
          quote.entries[0].tx.data?.toLowerCase().startsWith("0x095ea7b3");
        toast({ status: "warning", title: approvalOnly ? "Only the approval was submitted" : "Check your top up",
          description: "Check the paying account’s Activity before trying again." });
        return submitted();
      }
      if (response?.success) return submitted(quote, owner, asset);
      const message = response?.error ?? "Top up unavailable. Check Activity before trying again.";
      if (quote.kind !== "direct" && response?.broadcastRejected) {
        setResult({ key, quote, submissionError: message });
      } else {
        setResult({ key, error: message });
      }
    } catch {
      submitted();
    } finally {
      busy.current = false;
      setSending(false);
    }
  }
  return { quote, submissionError, error: state?.error, refresh: () => refresh(n => n + 1), confirm, sending };
}
