import { supportsEoa7702Execution } from "@/chrome/hardware/accountCapabilities";
import { buildSafeSwapProposalCalls } from "@/components/Swap/safeSwapProposal";
import { useCallback, useEffect, useRef, useState } from "react";
import { encodeBatchCalls } from "@/chrome/batchTxHandlers";
import { isDirectSigningAccountType } from "@/chrome/accounts/accountTypePolicy";
import { submitPreparedCalls, submittedActionId } from "@/components/Swap/executePreparedSwap";
import type { GroupFees } from "@/components/MultiToken/GroupGas";
import { useThemedToast } from "@/hooks/useThemedToast";
import { buildStakingTransactions, shouldBatchStakingTransactions } from "../model/stakingModel";
import { STAKING_CHAIN_ID, STAKING_CHAIN_NAME } from "../constants";
import type { PreparedStakingPlan, StakingAccountType, StakingState } from "../types";

export function useStakingController(input: {
  owner: string;
  accountId?: string;
  accountType: StakingAccountType;
  bunkerChainId?: number;
  onTransactionInitiated: (txId?: string) => void;
}) {
  const toast = useThemedToast();
  const preparing = useRef(false);
  const [plan, setPlan] = useState<PreparedStakingPlan | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [delegate, setDelegate] = useState<PreparedStakingPlan["delegation"]>(null);

  useEffect(() => {
    if (!input.accountId || !supportsEoa7702Execution(input.accountType)) {
      setDelegate(null);
      return;
    }
    chrome.runtime.sendMessage(
      { type: "getDelegationStatus", accountId: input.accountId, chainId: STAKING_CHAIN_ID },
      (response: any) => {
        if (!response?.success || !response.delegate) return setDelegate(null);
        setDelegate({
          delegate: response.delegate,
          needsAuth: Boolean(response.needsAuthorization),
          onchainDelegate: response.onchainDelegate ?? null,
        });
      },
    );
  }, [input.accountId, input.accountType]);

  const prepare = useCallback(async (action: PreparedStakingPlan["action"], amount: bigint, state: StakingState | null) => {
    if (!state || input.accountType === "impersonator" || submitting || preparing.current) return;
    const signer = input.accountId && isDirectSigningAccountType(input.accountType)
      ? { accountId: input.accountId, fromAddress: input.owner, accountType: input.accountType }
      : null;
    if (!signer && input.accountType !== "safeBunker") {
      toast({ title: "Staking unavailable for this account", status: "error" });
      return;
    }
    const transactions = buildStakingTransactions({
      action,
      amount,
      owner: input.owner,
      allowance: state.allowance,
    });
    const canBatch = shouldBatchStakingTransactions({
      accountType: input.accountType,
      transactionCount: transactions.length,
      hasDelegate: Boolean(delegate),
    });
    let bunkerRequestId: string | undefined;
    if (input.accountType === "safeBunker") {
      if (!input.accountId || input.bunkerChainId !== STAKING_CHAIN_ID) return;
      preparing.current = true;
      setSubmitting(true);
      try {
        bunkerRequestId = crypto.randomUUID();
        const response = await chrome.runtime.sendMessage({ type: "createSafeBunkerRequest", accountId: input.accountId,
          chainId: STAKING_CHAIN_ID, id: bunkerRequestId,
          calls: buildSafeSwapProposalCalls(transactions, STAKING_CHAIN_ID) });
        if (!response?.success) throw new Error(response?.error || "Could not prepare Bunker staking");
      } catch (error) {
        toast({ title: "Staking unavailable", description: error instanceof Error ? error.message : "Could not prepare staking", status: "error" });
        return;
      } finally { preparing.current = false; setSubmitting(false); }
    }
    setPlan({
      bunkerRequestId,
      action,
      amount,
      transactions,
      batchTx: canBatch
        ? encodeBatchCalls(transactions.map(({ tx }) => ({
            to: tx.to as `0x${string}`,
            data: (tx.data || "0x") as `0x${string}`,
            value: (tx.value || "0x0") as `0x${string}`,
          })), input.owner)
        : null,
      delegation: canBatch && input.accountType !== "bankr" ? delegate : null,
      signer,
    });
  }, [delegate, input.bunkerChainId, input.accountId, input.accountType, input.owner, submitting, toast]);

  const started = useRef(false);
  const confirm = useCallback(async (fees: GroupFees) => {
    if (!plan?.signer || started.current || !fees.valid || fees.expiresAt <= Date.now() ||
        plan.signer.accountId !== input.accountId || plan.signer.fromAddress !== input.owner ||
        plan.signer.accountType !== input.accountType) return;
    started.current = true;
    setSubmitting(true);
    try {
      const result = await submitPreparedCalls({
        purpose: "staking",
        ...plan,
        ...fees,
        accountLock: plan.signer,
        chainId: STAKING_CHAIN_ID,
        chainName: STAKING_CHAIN_NAME,
      });
      if (!result?.success) throw new Error(result?.error || "Could not submit the transaction");
      if (result.error) toast({ title: "Check transaction status", description: result.error, status: "warning" });
      input.onTransactionInitiated(submittedActionId(result));
    } catch (error) {
      started.current = false;
      toast({
        title: "Staking transaction failed",
        description: error instanceof Error ? error.message : "Could not submit the transaction",
        status: "error",
        duration: 4000,
      });
    } finally {
      setSubmitting(false);
    }
  }, [input, plan, toast]);

  return {
    plan,
    delegate,
    submitting,
    prepare,
    confirm,
    cancel: () => setPlan(null),
  };
}
