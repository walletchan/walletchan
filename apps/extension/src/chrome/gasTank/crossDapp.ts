import { getAddress, type Hex } from "viem";
import { isTankBatchSigner, type GroupReview } from "@/constants/gasTank";
import type { GasEstimate } from "../gas/types";
import type { PendingBatchTxRequest } from "../erc5792Types";
import { getCrossDappBatch, clearCrossDappBatch } from "../crossDappBatch/storage";
import { createCrossDappBatchResultRoute, parseCrossDappBatchResultRoute } from "../crossDappBatch/resultRoute";
import { enforceCrossDappBatchAuthorizationAtConfirmation } from "../crossDappBatch/lifecycle";
import { createCrossDappBatchFanOut, createCrossDappBatchFanOutFromRoute, publishCrossDappBatchShipResult } from "../crossDappBatch/completion";
import { shipCrossDappBatchLocal } from "../crossDappBatch/local";
import type { PendingTxRequest } from "../requests/pendingTxStorage";

type Review = Extract<GroupReview, {kind:"crossDapp"}>;

export async function checkStaged(review: Review) {
  const batch = await getCrossDappBatch();
  if (!batch || !batch.accountId || !isTankBatchSigner(batch.accountType) ||
      JSON.stringify(batch) !== JSON.stringify(review.snapshot)) throw Error("Batch changed");
  return batch;
}

export async function crossRequest(id: string, review: Review, historyId = id + ":" + crypto.randomUUID()): Promise<PendingBatchTxRequest> {
  const batch = await checkStaged(review);
  if (id !== "cross-dapp-batch-" + batch.createdAt || !review.delegation ||
      batch.entries.length !== review.calls.length) throw Error("Review the batch again");
  createCrossDappBatchResultRoute(batch);
  const from = getAddress(batch.fromAddress) as Hex;
  for (const [index,{tx}] of batch.entries.entries()) {
    const call = review.calls[index];
    if (tx.chainId !== batch.chainId || getAddress(tx.from) !== from || !tx.to || call.to !== tx.to ||
        call.data !== (tx.data ?? "0x") || call.value !== (tx.value ?? "0x0")) throw Error("Call changed");
  }
  return {id:historyId,accountId:batch.accountId,accountAddress:from,accountType:batch.accountType,
    timestamp:batch.createdAt,origin:"Cross-Dapp Batch",favicon:null,chainId:batch.chainId,chainName:batch.chainName,
    params:{version:"2.0.0",from,chainId:`0x${batch.chainId.toString(16)}`,calls:review.calls,atomicRequired:true}};
}

// Accepted batches leave staging so a new draft can never be cleared by an older job.
export async function takeCrossRequest(review:Review) {
  await checkStaged(review);
  await clearCrossDappBatch();
}

export async function authorizeCross(review:Review) {
  const authorization = await enforceCrossDappBatchAuthorizationAtConfirmation(review.snapshot,true);
  return authorization.authorized && authorization.commit().authorized;
}

export async function failCross(route:unknown,error:string,preparedId?:string) {
  // A crash before draft removal leaves the original prompts available for a fresh review.
  if (preparedId) {
    const staged = await getCrossDappBatch();
    if (staged && preparedId.startsWith("cross-dapp-batch-" + staged.createdAt + ":")) return;
  }
  const parsed = parseCrossDappBatchResultRoute(route);
  if (!parsed) throw Error("Invalid result route");
  const fanOut = createCrossDappBatchFanOutFromRoute(parsed);
  await Promise.all([fanOut.walletSendCalls({kind:"error",error}),fanOut.ethSendTransactions({kind:"error",error})]);
}

export async function executeCross(review:Review, pending:PendingTxRequest, estimates:GasEstimate[],
  guard:{nonce:number; rpcUrl:string; signer:import("../eoaExecution/signer").EoaExecutionSigner; assertCurrent:()=>void}) {
  const batch = review.snapshot;
  const ship = await shipCrossDappBatchLocal({
    accountId:pending.accountId!,accountAddress:getAddress(batch.fromAddress) as Hex,accountType:pending.accountType === "privateKey" ? "privateKey" : "seedPhrase",
    password:"",chainId:batch.chainId,precomputedGasEstimates:estimates,
    encoded:{to:pending.tx.to!,data:pending.tx.data!,value:"0x0"},
    refill:{...guard,review:review.delegation!},
    authorizeBeforeEffect:()=>enforceCrossDappBatchAuthorizationAtConfirmation(batch,true),
  });
  // A consumed draft has no remaining prompts to return to on authorization failure.
  await publishCrossDappBatchShipResult({historyId:pending.id,callCount:batch.entries.length,batch,detached:true,
    ship:ship.kind==="authorization" || ship.kind==="retryable" ? {kind:"error",error:ship.error} : ship,
    fanOut:createCrossDappBatchFanOut(batch)});
}
