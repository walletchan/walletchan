import { resolveSwapRoute } from "@/constants/swapSubmission";
import { getAccountTypeCapabilities, isEoa7702SupportedAccount as isEoa7702ExecutionAccount } from "../../hardware/accountCapabilities";
import { resolveEoaExecutionSigner } from "../../eoaExecution/signer";
import { BANKR_SUPPORTED_CHAIN_IDS } from "../../../constants/networks";
import { bindPendingBankrCredential } from "../../bankr/credentialBinding";
import { prepareLocalSwap, releaseUnsent, failPreparedTail, type RefilledSequence } from "./localSequence";
import { swapReviewGuard } from "./review";
import { pinnedTxRequest } from "../../requests/pinnedRequest";
import { addTxToHistory, discardUnbroadcastTx } from "../../txHistoryStorage";
import type {
  BankrAccount,
} from "../../types";
import { getUnlockedBankrApiKey } from "../bankrSession";
import { getRpcUrl } from "../rpcConfig";
import {
  resolveLocalSwapPrivateKey,
  resolveLockedSwapAccount,
  resolveSwapChain,
  validateLockedSwapTransactions,
} from "./accountPolicy";
import { processSwapTxBankr } from "./bankrLeg";
import { broadcastSwapTxLocal } from "./localBroadcast";
import { executeImpersonatedSwap } from "./impersonated";
import { executeHardwareSwap } from "./hardwareDirect";
import type {
  SwapAccountLock,
  SwapExecutionResult,
  SwapGasOverride,
  SwapTxEntry,
} from "./types";

/** Execute a reviewed swap sequence against its pinned account and chain. */
export async function handleExecuteSwapDirect(
  transactions: SwapTxEntry[],
  chainName: string,
  gasEstimates?: SwapGasOverride[],
  accountLock?: SwapAccountLock,
  policy: { allowImpersonator: boolean; refill?: RefilledSequence } = { allowImpersonator: true },
): Promise<SwapExecutionResult> {
  if (transactions.length === 0) {
    return { success: false, error: "No transactions provided" };
  }

  const chainId = transactions[0].tx.chainId;
  const locked = await resolveLockedSwapAccount(accountLock);
  if (!locked.ok) return { success: false, error: locked.error };
  const validation = validateLockedSwapTransactions(
    transactions,
    locked.account.address,
    chainId,
  );
  if (!validation.ok) return { success: false, error: validation.error };

  // Preserve the legacy configured-chain gate for every wallet type.
  if (!(await getRpcUrl(chainId))) {
    return { success: false, error: `Chain ${chainId} not configured` };
  }

  const account = locked.account;
  const {refill} = policy;
  if (refill && (account.type !== "seedPhrase" && account.type !== "privateKey")) throw Error("Swap signer changed");
  if (account.type === "impersonator") {
    if (!policy.allowImpersonator) {
      return { success: false, error: "View-only accounts cannot execute staking transactions" };
    }
    return executeImpersonatedSwap(
      transactions,
      chainName,
      account,
      gasEstimates,
    );
  }
  if (account.type === "bankr") {
    if (!BANKR_SUPPORTED_CHAIN_IDS.has(chainId)) {
      return {
        success: false,
        error: "Chain not supported for Bankr API accounts",
      };
    }
    const apiKey = await getUnlockedBankrApiKey();
    if (!apiKey) return { success: false, error: "Wallet must be unlocked" };
    return executeBankrSwap(transactions, chainName, account, apiKey);
  }

  if (!getAccountTypeCapabilities(account.type).directSwap) {
    return {
      success: false,
      error:
        "Built-in swaps are not supported for this account. Use a swap dapp instead.",
    };
  }

  if (account.type === "walletConnect") {
    const { executeRemoteSequence } = await import("../../walletConnectSigner/sequence");
    return executeRemoteSequence(account, transactions, chainName, gasEstimates);
  }

  if (account.type === "ledger" || account.type === "keycardShell" || account.type === "trezor") {
    return executeHardwareSwap(transactions, chainName, account, gasEstimates);
  }

  if (!isEoa7702ExecutionAccount(account)) {
    return { success: false, error: "Unsupported account type" };
  }
  const privateKey = refill?.signer ?? (account.type === "gridplus"
    ? await resolveEoaExecutionSigner(account, "", crypto.randomUUID())
    : await resolveLocalSwapPrivateKey(account));
  if (!privateKey) return { success: false, error: "Wallet must be unlocked" };

  const network = await resolveSwapChain(chainId);
  const { rpcUrl, customChainMeta } = network;
  if (refill && rpcUrl !== refill.rpcUrl) throw Error("Swap network changed");
  const swapRoute = resolveSwapRoute(chainId, transactions, network);
  const checkReview = swapReviewGuard(transactions);
  const assertCurrent = () => { checkReview(); refill?.assertCurrent(); };
  // Resolving the signer and network can outlive an otherwise valid review.
  checkReview();
  const prepared = await prepareLocalSwap(
    transactions,
    chainName,
    account,
    chainId,
    checkReview,
    gasEstimates,
    refill,
  );

  for (let index = 0; index < prepared.length; index += 1) {
    const item = prepared[index];
    if (refill) {
      try {
        await refill.beforeLeg(index);
        assertCurrent();
      } catch (error) {
        releaseUnsent(prepared.slice(index));
        const expired = transactions.some(tx => tx.reviewExpiresAt !== undefined && Date.now() >= tx.reviewExpiresAt);
        await failPreparedTail(prepared.slice(index), expired
          ? "Swap quote expired. Remaining calls were not sent."
          : "Couldn’t verify the next swap step. Check Activity.");
        throw error;
      }
    }
    const result = await broadcastSwapTxLocal(
      item.txId,
      item.pending,
      account,
      privateKey,
      item.nonce,
      rpcUrl,
      customChainMeta,
      gasEstimates?.[index],
      assertCurrent,
      swapRoute,
      !!swapRoute && !refill && index + 1 < prepared.length,
    );
    if (!result.success) {
      const submitted = !!result.txHash;
      releaseUnsent(prepared.slice(submitted ? index + 1 : index));
      if (result.rejected && !refill && index === 0) {
        for (const leg of prepared) {
          if (!await discardUnbroadcastTx(leg.txId).catch(() => false))
            await failPreparedTail([leg], result.error!);
        }
        return { success: false, broadcastRejected: true, error: result.error };
      }
      // Preserve a completed prerequisite or refill. Never offer to replay it.
      if (result.rejected) await failPreparedTail([item], result.error!);
      await failPreparedTail(prepared.slice(index + 1), "Skipped because an earlier transaction failed");
      return {
        success: index > 0 || submitted,
        txIds: prepared.map(({ txId }) => txId),
        error: `Transaction ${index + 1}/${prepared.length}: ${result.error || "Unknown error"}`,
      };
    }
    if (result.broadcastUncertain) {
      releaseUnsent(prepared.slice(index + 1));
      await failPreparedTail(
        prepared.slice(index + 1),
        "Skipped because the previous transaction's broadcast is still unconfirmed",
      );
      return { success: true, txIds: prepared.map(({ txId }) => txId),
        error: "Broadcast unconfirmed. Check Activity before trying again." };
    }
  }

  return { success: true, txIds: prepared.map(({ txId }) => txId) };
}

async function executeBankrSwap(
  transactions: SwapTxEntry[],
  chainName: string,
  account: BankrAccount,
  apiKey: string,
): Promise<SwapExecutionResult> {
  const txIds: string[] = [];
  const assertCurrent = swapReviewGuard(transactions);
  for (const entry of transactions) {
    const txId = crypto.randomUUID();
    txIds.push(txId);
    const pending = await bindPendingBankrCredential(
      pinnedTxRequest(account, {
        id: txId,
        tx: entry.tx,
        origin: entry.origin,
        favicon: entry.favicon,
        chainName,
        timestamp: Date.now(),
        trustedInternal: true,
      }),
    );
    const leg = await processSwapTxBankr(
      txId,
      pending,
      apiKey,
      entry.functionName,
      { swapMeta: entry.swapMeta, bridge: entry.bridge },
      undefined,
      assertCurrent,
    );
    if (leg.kind === "accepted") continue;

    const attemptedLegCount = txIds.length;
    const skippedError =
      leg.kind === "ambiguous"
        ? "Skipped because the previous Bankr submission outcome is unknown"
        : "Skipped because an earlier Bankr transaction failed";
    for (const skipped of transactions.slice(txIds.length)) {
      const skippedId = crypto.randomUUID();
      txIds.push(skippedId);
      const skippedPending = pinnedTxRequest(account, {
        id: skippedId,
        tx: skipped.tx,
        origin: skipped.origin,
        favicon: skipped.favicon,
        chainName,
        timestamp: Date.now(),
        trustedInternal: true,
      });
      await addTxToHistory({
        id: skippedId,
        status: "failed",
        tx: skippedPending.tx,
        origin: skippedPending.origin,
        favicon: skippedPending.favicon,
        chainName,
        chainId: skippedPending.tx.chainId,
        createdAt: skippedPending.timestamp,
        accountType: "bankr",
        functionName: skipped.functionName,
        swapMeta: skipped.swapMeta,
        bridge: skipped.bridge,
        error: skippedError,
        completedAt: Date.now(),
      });
    }
    return {
      success: leg.kind === "ambiguous" || attemptedLegCount > 1,
      txIds,
      error: leg.error,
    };
  }
  return { success: true, txIds };
}
