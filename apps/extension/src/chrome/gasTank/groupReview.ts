import { RefillReadPending, tankError } from "./errors";
import { getAddress } from "viem";
import { crossRequest } from "./crossDapp";
import { isTankBatchSigner, reviewGas, groupValue, type GroupReview } from "@/constants/gasTank";
import { encodeBatchCalls, omitOuterValueForEip7702 } from "../batch/batchTxEncoding";
import { matchesDelegationReview } from "../delegation/review";
import { resolveActiveDelegate } from "@/utils/delegationResolution";
import { getPendingBatchTxRequestById } from "../requests/pendingBatchTxStorage";
import type { PendingTxRequest } from "../requests/pendingTxStorage";
import { pinnedBatchTxRequest } from "../requests/pinnedRequest";
import { reviewedBatchCalls } from "../transactions/swaps/review";
import { groupHistoryMetadata } from "../transactions/swaps/historyMetadata";
import { resolveLockedSwapAccount, validateLockedSwapTransactions } from "../transactions/swaps/accountPolicy";
import type { GasEstimate } from "../gas/types";
import type { PendingBatchTxRequest } from "../erc5792Types";
import { getStoredResolvedChainById } from "@/lib/chains";

export type Group = {
  review: GroupReview;
  batch: PendingBatchTxRequest;
  deadline?: number;
};

async function swapBatch(review: Extract<GroupReview,{kind:"swap"}>, id: string, timestamp: number) {
  const {accountId, from, chainId, entries} = review;
  const locked = await resolveLockedSwapAccount({accountId, fromAddress:from});
  const chain = await getStoredResolvedChainById(chainId);
  if (!chain || !locked.ok || (locked.account.type !== "seedPhrase" && locked.account.type !== "privateKey") ||
      !validateLockedSwapTransactions(entries, from, chainId).ok ||
      entries.some(e => e.rescueOutput) || !entries.some(e => e.swapMeta || e.bridge))
    throw Error("Review the swap again");
  const {origin, favicon} = groupHistoryMetadata(entries);
  return pinnedBatchTxRequest(locked.account, {
    id, timestamp, chainId, chainName:chain.name, trustedInternal:true,
    origin:origin ?? "Swap", favicon:favicon ?? null,
    params:{version:"1.0", chainId:`0x${chainId.toString(16)}`, from:getAddress(from) as `0x${string}`, calls:reviewedBatchCalls(entries)},
  });
}

export async function prepareGroup(id:string, review:GroupReview, prior?:Group) {
  if (review.kind !== "swap" && review.kind !== "crossDapp" && review.kind !== "batch") throw Error("Invalid review");
  const batch = review.kind === "swap"
    ? await swapBatch(review,prior?.batch.id ?? crypto.randomUUID(),prior?.batch.timestamp ?? Date.now())
    : review.kind === "crossDapp" ? await crossRequest(id,review,prior?.batch.id) : await getPendingBatchTxRequestById(id);
  if (!batch || !isTankBatchSigner(batch.accountType) || !batch.accountAddress || !batch.accountId ||
      batch.intakeStatus === "validating" || batch.privacyRagequitMeta ||
      (review.kind === "batch" && JSON.stringify(review.calls) !== JSON.stringify(batch.params.calls)))
    throw Error("Batch changed");
  const {calls} = batch.params;
  const from = getAddress(batch.accountAddress);
  const sequential = review.kind === "swap" && review.sequential === true;
  const atomic = review.kind === "crossDapp" || (!sequential && calls.length > 1);
  if ((sequential && calls.length < 2) || !calls.length || calls.some(c => !c.to) || (batch.params.from && getAddress(batch.params.from) !== from) ||
      atomic !== !!review.delegation) throw Error("Review one transaction at a time");
  groupValue(calls);
  const outer = !atomic ? calls[calls.length-1] : omitOuterValueForEip7702(encodeBatchCalls(calls,from));
  const pending:PendingTxRequest = {id:batch.id, accountType:batch.accountType, accountId:batch.accountId,
    accountAddress:from, timestamp:batch.timestamp, origin:batch.origin, favicon:batch.favicon,
    chainName:batch.chainName, tx:{from, chainId:batch.chainId,to:getAddress(outer.to!),data:outer.data,value:outer.value}};
  const deadlines = review.kind === "swap" ? review.entries.flatMap(e => e.reviewExpiresAt ?? []) : [];
  if (review.kind === "swap" && (!deadlines.length || deadlines.some(d => !Number.isSafeInteger(d) || d <= Date.now())))
    throw Error("Refresh swap quote");
  const group: Group = {batch, review, deadline:deadlines.length ? Math.min(...deadlines) : undefined};
  return {pending,group};
}

export async function validateGroup(group: Group, rpcUrl:string) {
  const {batch, review, deadline} = group;
  if (deadline !== undefined && Date.now() >= deadline) throw Error("Swap quote expired");
  if (!review.delegation) return;
  const current = await resolveActiveDelegate({accountId:batch.accountId!, accountAddress:getAddress(batch.accountAddress!) as `0x${string}`,
    chainId:batch.chainId, rpcUrl});
  if (current.onchainReadFailed || current.capabilityReadFailed) throw new RefillReadPending("Delegation RPC read failed");
  if (!matchesDelegationReview(review.delegation,current)) throw Error("Delegation changed");
  return review.delegation.needsAuth ? getAddress(review.delegation.delegate) : undefined;
}

export async function confirmGroup(id:string, quoteId:string, review:GroupReview, estimates:GasEstimate[], names?:string[]) {
  try {
    const {getGroupQuote} = await import("./refillReview");
    const prior = getGroupQuote(quoteId,id);
    if (!prior || JSON.stringify(prior.review) !== JSON.stringify(review)) throw Error("Review changed");
    const {pending,group} = await prepareGroup(id,review,prior);
    const gas = reviewGas(review,estimates,group.batch.chainId);
    if (!gas) throw Error("Refresh gas");
    const label = review.kind === "swap" ? pending.origin : review.kind === "crossDapp"
      ? `${review.calls.length} calls` : names?.join(", ") || "Batch";
    const {acceptRefill} = await import("./refillJob");
    await acceptRefill(quoteId,pending,gas,undefined,label,group);
    return {success:true,txIds:[pending.id]};
  } catch (error) { return {success:false,error:tankError(error,"Refresh the request and Gas Tank quote.")}; }
}
