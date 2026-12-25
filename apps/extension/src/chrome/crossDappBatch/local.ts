import { isTransactionBroadcastRejected } from "../localSigning/broadcastRejection";
import { resolveEoaExecutionSigner } from "../eoaExecution/signer";
import { prepareAtomicAuthorization, assertAtomicDelegateCurrent } from "../eoaExecution/authorization";
import { getStoredResolvedChainById } from "../../lib/chains";
import {
  resolveActiveDelegate,
} from "../../utils/delegationResolution";
import { getAccountById } from "../accountStorage";
import { bumpGasForEip7702Auth, type GasEstimate } from "../gasEstimation";
import { getNextNonce, releaseUnusedNonce, resetNonce } from "../forceInclusion/nonceManager";
import {
  isBroadcastOutcomeUncertain,
} from "../localSigner";
import {
  beginPendingRequestEffectLease,
  guardPendingRequestEffectLease,
} from "../requests/pendingRequestResolution";
import type { CrossDappBatchAuthorizationResult } from "./lifecycle";
import type { CrossDappBatchShipResult } from "./types";

import { matchesDelegationReview, type DelegationReview } from "../delegation/review";
import { readOnchainDelegate } from "@/utils/delegationResolution";

interface LocalShipArgs {
  eligibility?: import("./accountPolicy").BatchDelegate | null;
  refill?: { nonce:number; rpcUrl:string; review:DelegationReview; signer:import("../eoaExecution/signer").EoaExecutionSigner; assertCurrent:()=>void };
  accountId: string;
  accountAddress: `0x${string}`;
  accountType: "privateKey" | "seedPhrase" | "gridplus";
  chainId: number;
  encoded: { to: string; data: string; value: string };
  password: string;
  precomputedGasEstimates?: GasEstimate[];
  authorizeBeforeEffect: () => Promise<CrossDappBatchAuthorizationResult>;
}

/** Sign one cross-dapp batch locally through EIP-7702 + ERC-7821. */
export async function shipCrossDappBatchLocal(
  args: LocalShipArgs,
): Promise<CrossDappBatchShipResult> {
  const account = await getAccountById(args.accountId);
  if (!account || account.type !== args.accountType || account.address.toLowerCase() !== args.accountAddress.toLowerCase()) return { kind: "error", error: "Pending request account changed" };
  if (account.compromised)
    return { kind: "error", error: "Use More → Rescue funds for a compromised account." };
  let signer;
  try { signer = args.refill?.signer ?? await resolveEoaExecutionSigner(account, args.password, "cross-dapp-batch"); }
  catch (error) { return { kind: "error", error: error instanceof Error ? error.message : "Wallet must be unlocked" }; }

  const resolved = await getStoredResolvedChainById(args.chainId);
  if (!resolved?.rpcUrl) {
    return { kind: "error", error: "Chain has no RPC URL configured" };
  }
  const rpcUrl = resolved.rpcUrl;
  const customChainMeta = resolved.isCustom
    ? {
        name: resolved.name,
        nativeCurrency: resolved.nativeCurrency,
        explorer: resolved.explorer || undefined,
      }
    : undefined;
  // Reuse only this confirmation's probe, never a UI quote or previous request.
  // Re-read the live delegation alongside the nonce before using that plan.
  const initial = args.eligibility;
  if (initial && initial.rpcUrl !== rpcUrl) return {kind:"authorization",error:"The network changed. Review the batch again."};
  const resolution = initial?.plan ?? await resolveActiveDelegate({
    accountId: args.accountId,
    accountAddress: args.accountAddress,
    chainId: args.chainId,
    rpcUrl,
  });
  if (args.refill && (rpcUrl !== args.refill.rpcUrl || !matchesDelegationReview(args.refill.review,resolution)))
    return {kind:"error",error:"The reviewed network or delegation changed."};
  if (!resolution.delegate) {
    return {
      kind: "error",
      error:
        "This account isn't delegated to a compatible smart account on this chain. Set a custom delegate in Account Settings or switch chains.",
    };
  }

  try {
    const [txNonce, current] = await Promise.all([
      getNextNonce(args.accountAddress, args.chainId),
      initial && readOnchainDelegate(rpcUrl, args.chainId, args.accountAddress),
    ]);
    if (current && (!current.ok || current.delegate?.toLowerCase() !== resolution.onchainDelegate?.toLowerCase())) {
      releaseUnusedNonce(args.accountAddress, args.chainId, txNonce);
      return {kind:"authorization",error:"Delegation changed. Review the batch again."};
    }
    if (args.refill && args.refill.nonce !== txNonce) throw Error("Batch nonce changed");
    const { needsAuthorization, authorizationList } = await prepareAtomicAuthorization({ signer,
      address: args.accountAddress, chainId: args.chainId, txNonce, delegate: resolution.delegate,
      needsAuthorization: resolution.needsAuthorization, reviewed:!!args.refill || !!initial, rpcUrl, customChainMeta });

    const fees = combinedGasPolicy(
      args.chainId,
      needsAuthorization && !args.refill,
      args.precomputedGasEstimates,
    );
    const authorization = await args.authorizeBeforeEffect();
    if (!authorization.authorized) {
      return { kind: "authorization", error: authorization.error };
    }
    const commit = authorization.commit();
    if (!commit.authorized) {
      await commit.terminalize();
      return { kind: "authorization", error: commit.error };
    }
    const effectLease = beginPendingRequestEffectLease(
      "crossDappBatch",
      "active",
    );
    if (!effectLease) {
      return { kind: "error", error: "Wallet reset is in progress" };
    }
    const effectGuard = guardPendingRequestEffectLease(effectLease);

    let result: import("../localSigning/types").SignedTransaction;
    try {
      result = await signer.signAndBroadcast(
        {
          from: args.accountAddress,
          to: args.encoded.to,
          data: args.encoded.data,
          value: args.encoded.value,
          chainId: args.chainId,
          nonce: txNonce,
          gas: fees.gas,
          maxFeePerGas: fees.maxFeePerGas,
          maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
          ...(authorizationList
            ? { type: "eip7702", authorizationList }
            : {}),
        },
        rpcUrl,
        customChainMeta,
        async () => {
          if (args.accountType === "gridplus" && !authorizationList) await assertAtomicDelegateCurrent(rpcUrl, args.chainId, args.accountAddress, resolution.delegate!);
          if (args.refill) {
            const current = await readOnchainDelegate(rpcUrl,args.chainId,args.accountAddress);
            if (!current.ok || current.delegate?.toLowerCase() !== args.refill.review.onchainDelegate?.toLowerCase())
              throw Error("Delegation changed during signing.");
          }
          const finalAuthorization = await args.authorizeBeforeEffect();
          if (!finalAuthorization.authorized) {
            throw new Error(finalAuthorization.error);
          }
          const latestAccount = await getAccountById(args.accountId);
          const finalCommit = finalAuthorization.commit();
          if (!finalCommit.authorized) {
            await finalCommit.terminalize();
            throw new Error(finalCommit.error);
          }
          if (
            !latestAccount || latestAccount.compromised ||
            latestAccount.type !== args.accountType ||
            latestAccount.address.toLowerCase() !==
              args.accountAddress.toLowerCase()
          ) {
            throw new Error("Pending request account is no longer available");
          }
          args.refill?.assertCurrent();
          if (args.accountType === "gridplus") return () => {
            if (!finalAuthorization.commit().authorized) throw new Error("Batch source authorization changed during signing");
            effectGuard.beginEffect();
          };
          effectGuard.beginEffect();
        },
      );
      effectGuard.settleEffect();
    } catch (error) {
      if (isTransactionBroadcastRejected(error)) effectGuard.settleEffect();
      throw error;
    } finally {
      effectGuard.releaseIfSafe();
    }

    if (result.receipt) {
      const success =
        result.receipt.status === "success" ||
        (result.receipt.status as unknown) === "0x1";
      return success
        ? { kind: "ok", txHash: result.txHash, status: "success" }
        : {
            kind: "reverted",
            txHash: result.txHash,
            error: "Transaction reverted",
          };
    }
    return {
      kind: "ok",
      txHash: result.txHash,
      status: "pending",
      broadcastUncertain: isBroadcastOutcomeUncertain(result),
    };
  } catch (error) {
    resetNonce(args.accountAddress, args.chainId);
    return {
      kind: "error",
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

function combinedGasPolicy(
  chainId: number,
  needsAuthorization: boolean,
  estimates?: GasEstimate[],
): {
  gas: string;
  maxFeePerGas?: string;
  maxPriorityFeePerGas?: string;
} {
  const summed = estimates?.reduce(
    (total, estimate) => total + (Number(estimate?.gasLimit) || 0),
    0,
  );
  const fallback = 120_000 * Math.max(1, estimates?.length ?? 8) + 80_000;
  let gas = BigInt(Math.ceil(summed && summed > 0 ? summed : fallback));
  if (needsAuthorization) gas = bumpGasForEip7702Auth(chainId, gas, 1);
  let maxFeePerGas: string | undefined;
  let maxPriorityFeePerGas: string | undefined;
  for (const estimate of estimates ?? []) {
    if (
      estimate?.maxFeePerGas &&
      (!maxFeePerGas || BigInt(estimate.maxFeePerGas) > BigInt(maxFeePerGas))
    ) {
      maxFeePerGas = estimate.maxFeePerGas;
    }
    if (
      estimate?.maxPriorityFeePerGas &&
      (!maxPriorityFeePerGas ||
        BigInt(estimate.maxPriorityFeePerGas) >
          BigInt(maxPriorityFeePerGas))
    ) {
      maxPriorityFeePerGas = estimate.maxPriorityFeePerGas;
    }
  }
  return { gas: `0x${gas.toString(16)}`, maxFeePerGas, maxPriorityFeePerGas };
}
