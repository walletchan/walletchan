import type { Hex } from "viem";
import type { EoaExecutionSigner } from "../eoaExecution/signer";
import { getBundleStatus, updateBundleStatus } from "../batch/bundleStatusStorage";
import { BUNDLE_STATUS } from "../erc5792Types";
import { writeResultToStorage } from "../transactions/runtime";
import { executeCross, failCross, takeCrossRequest } from "./crossDapp";
import { executeSequence } from "./sequence";
import type { GroupGas } from "@/constants/gasTank";
import type { Observation } from "./refillJournal";
import type { PendingRequestEffectLease } from "../requests/pendingRequestResolution";
import type { Group } from "./groupReview";
import { groupHistoryMetadata } from "../transactions/swaps/historyMetadata";
import { getPendingBatchTxRequestById, removePendingBatchTxRequest } from "../requests/pendingBatchTxStorage";
import { removePendingTxRequest, getPendingTxRequestById } from "../requests/pendingTxStorage";

export function groupHistory(group?:Group) {
  if (group?.review.kind === "crossDapp") return {batchCallOrigins:group.review.snapshot.entries.map(
    ({origin,favicon}) => ({origin,favicon}))};
  if (group?.review.kind !== "swap") return {};
  const {bridge,swapMeta} = groupHistoryMetadata(group.review.entries);
  const swaps = group.review.entries.filter(entry => entry.swapMeta);
  const retry = swaps.length === 1 && swaps[0].refillRetry;
  if (!swapMeta || !retry) return {bridge,swapMeta};
  const {sell,sellDecimals,buy,buyDecimals,amount,slippageBps} = retry;
  return {bridge,swapMeta:{...swapMeta,refillRetry:{sell,sellDecimals,buy,buyDecimals,amount,slippageBps}}};
}
export function family(group?:Group) {
  if (group?.review.kind === "crossDapp") return "crossDappBatch";
  return !group ? "transaction" : group.review.kind === "swap" ? "internalOperation" : "batchTransaction";
}
export async function takeRequest(id:string, group?:Group) {
  if (!group) return removePendingTxRequest(id);
  if (group.review.kind === "swap") return;
  if (group.review.kind === "crossDapp") return takeCrossRequest(group.review);
  if (JSON.stringify(await getPendingBatchTxRequestById(id)) !== JSON.stringify(group.batch))
    throw Error("Batch changed");
  await updateBundleStatus(id,{atomic:true});
  await removePendingBatchTxRequest(id);
}
export async function stillPending(id:string, group?:Group) {
  if (!group) return getPendingTxRequestById(id);
  return group.review.kind === "batch" && await getPendingBatchTxRequestById(id);
}

export async function checkSplit(p:import("../requests/pendingTxStorage").PendingTxRequest) {
  if (!p.parentBundleId) return;
  const status = await getBundleStatus(p.parentBundleId);
  if (!status?.splitMode || status.status !== BUNDLE_STATUS.PENDING || status.splitNextIndex !== p.bundleIndex ||
      status.chainId !== p.tx.chainId || status.splitContext?.accountId !== p.accountId)
    throw Error("Split batch changed");
}

export async function failOriginal(id:string, error:string, observation?:Partial<Pick<Observation,"batch"|"route"|"step">>) {
  const {batch,route} = observation ?? {};
  if (route) return failCross(route,error,observation?.step === "prepared" ? id : undefined);
  // A restart may land after the history insert but before takeRequest.
  // Consume the original prompt before reporting failure to its caller.
  if (observation?.step === "prepared") {
    if (batch) await removePendingBatchTxRequest(id);
    else if (await getPendingTxRequestById(id)) await removePendingTxRequest(id);
  }
  if (!batch) {
    const {getTxById} = await import("../txHistoryStorage");
    const row = await getTxById(id);
    if (row?.parentBundleId && row.bundleIndex !== undefined) {
      const {advanceSplitBundle} = await import("../forceInclusion/splitBatchSequencer");
      await advanceSplitBundle({bundleId:row.parentBundleId,bundleIndex:row.bundleIndex,outcome:"rejected",errorMessage:error});
    }
  }
  if (batch) await updateBundleStatus(id,{status:BUNDLE_STATUS.OFFCHAIN_FAILURE,error,completedAt:Date.now()});
  await writeResultToStorage((batch ? "batchTxResult:" : "txResult:") + id,{success:false,error});
}

export async function executeGroup(group:Group, signer:EoaExecutionSigner, lease:PendingRequestEffectLease,
  job:{pending:import("../requests/pendingTxStorage").PendingTxRequest; nonce:number; rpcUrl:string; expiresAt:number; gas:GroupGas}, beforeLeg:(index:number)=>Promise<void>) {
  const {batch,review} = group;
  const account = {id:batch.accountId!,address:batch.accountAddress!,type:batch.accountType!};
  const refill = {signer,expiresAt:job.expiresAt,nonce:job.nonce,rpcUrl:job.rpcUrl, assertCurrent:() => {
    if (Date.now() >= job.expiresAt) throw Error("Review expired");
  }};
  const estimates = [{...job.gas,baseFee:"0",estimatedCostWei:"0",nativePriceUsd:null,nativeCurrencySymbol:"",
    accountBalance:"0",insufficientBalance:false,estimationFailed:false,dappProvidedGas:false}];
  if (review.kind === "crossDapp" || (review.kind === "swap" && review.sequential)) {
    try {
      if (review.kind === "crossDapp") await executeCross(review,job.pending,estimates,refill);
      else await executeSequence(review,job.pending,job.gas.legs!,refill,beforeLeg);
    } finally { lease.release(); }
    return;
  }
  if (!review.delegation) {
    const {processSingleLocalBatch} = await import("../batch/batchSingleExecution");
    return processSingleLocalBatch(batch.id,batch,account,signer,undefined,estimates,lease,refill);
  }
  const {processBatchTransactionAtomic7702InBackground} = await import("../batch/batchLocalCoordinator");
  const {delegate,needsAuth,onchainDelegate} = review.delegation;
  await processBatchTransactionAtomic7702InBackground(batch.id,batch,account,signer,delegate as Hex,
    needsAuth,undefined,estimates,undefined,lease,{onchainDelegate,assertCurrent:refill.assertCurrent,refill});
}
