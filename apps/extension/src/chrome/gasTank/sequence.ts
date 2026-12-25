import { unavailableSimulation } from "./errors";
import { getAddress, type Hex, type PublicClient } from "viem";
import type { GroupReview } from "@/constants/gasTank";
import type { Group } from "./groupReview";
import type { Observation } from "./refillJournal";
import type { GasOverrides } from "../transactions/localExecution";
import type { PendingTxRequest } from "../requests/pendingTxStorage";
import { getTxById, updateTxInHistory } from "../txHistoryStorage";
import { getStoredResolvedChainById } from "@/lib/chains";
import { getAccountById } from "../accountStorage";
import { getGasClient } from "../gas/client";
import { measureBatchCalls } from "../gas/batchInjection";
import { MAX_BATCH_CALLS } from "../provider/limits";

// Run all calls in order so the swap observes its preceding approval.
// A missing state override is tolerated. Explicit failures still stop the swap.
export async function simulateSequence(client:PublicClient, group:Group, legs:GasOverrides[], baseFee:bigint) {
  const {batch} = group;
  if (legs.length !== batch.params.calls.length || legs.length > MAX_BATCH_CALLS || legs.length < 2)
    throw Error("Swap steps changed");
  const calls = batch.params.calls.map((call,index) => {
    const {gasLimit,maxFeePerGas,maxPriorityFeePerGas} = legs[index];
    const tip = BigInt(maxPriorityFeePerGas);
    if (BigInt(gasLimit) < 21000n || tip < 0n || BigInt(maxFeePerGas) < baseFee + tip || BigInt(maxFeePerGas) <= 0n)
      throw Error("Swap fee changed");
    return {to:getAddress(call.to!) as Hex,data:(call.data ?? "0x") as Hex,value:BigInt(call.value ?? "0")};
  });
  const result = await measureBatchCalls(client,getAddress(batch.accountAddress!) as Hex,calls).catch(unavailableSimulation);
  if (!result) return;
  if (!result.allSuccess || result.gasUsedPerCall.some((used,index)=>used > BigInt(legs[index].gasLimit)))
    throw Error("Swap simulation failed");
}

function historyId(id:string,index:number,count:number) {
  return index === count - 1 ? id : id + ":leg:" + index;
}

export async function executeSequence(review:Extract<GroupReview,{kind:"swap"}>, pending:PendingTxRequest,
  legs:GasOverrides[], guard:{nonce:number;rpcUrl:string;expiresAt:number;signer:import("../eoaExecution/signer").EoaExecutionSigner; assertCurrent:()=>void}, beforeLeg:(index:number)=>Promise<void>) {
  const {handleExecuteSwapDirect} = await import("../transactions/swaps/direct");
  const historyIds = legs.map((_,index)=>historyId(pending.id,index,legs.length));
  try {
    const result = await handleExecuteSwapDirect(review.entries,pending.chainName,legs,
      {accountId:review.accountId,fromAddress:review.from},{allowImpersonator:false,refill:{
        ...guard,historyIds,beforeLeg:async index => {
          if (index > 0) {
            const prior = await getTxById(historyIds[index-1]);
            if (!prior?.txHash || prior.broadcastUncertain) throw Error("Missing prior receipt");
            guard.assertCurrent();
            const client = await getGasClient(review.chainId);
            if (!client) throw Error("Swap network unavailable");
            const receipt = await client.waitForTransactionReceipt({
              hash:prior.txHash as Hex, timeout:Math.max(1,guard.expiresAt-Date.now()), checkReplacement:false,
            });
            if (receipt.status !== "success" || receipt.transactionHash !== prior.txHash) throw Error("Swap step failed");
          }
          const account = await getAccountById(review.accountId);
          const chain = await getStoredResolvedChainById(review.chainId);
          if ((account?.type !== "seedPhrase" && account?.type !== "privateKey") || account.compromised || chain?.rpcUrl !== guard.rpcUrl ||
              (chain.hidden && review.chainId !== 8453) || chain.isCustom) throw Error("Swap context changed");
          await beforeLeg(index);
        },
      }});
    if (!result.success) throw Error(result.error);
  } catch {
    const row = await getTxById(pending.id);
    if (row?.status === "processing" && !row.txHash)
      await updateTxInHistory(pending.id,{status:"failed",completedAt:Date.now(),error:"Swap stopped. Check Activity."});
  }
}

// The checkpoint precedes each dispatch. A crash never authorizes replay.
export async function interruptSequence(entry:Observation) {
  const count = entry.sequenceLength;
  if (!count || count > MAX_BATCH_CALLS || entry.step !== "broadcasting") return;
  for (let index=0; index<count; index++) {
    const id = historyId(entry.id,index,count);
    const row = await getTxById(id);
    if (!row || row.status !== "processing" || row.txHash) continue;
    const uncertain = entry.leg !== undefined && index <= entry.leg;
    await updateTxInHistory(id,{status:"failed",completedAt:Date.now(),broadcastUncertain:uncertain,
      ...(row.gasTank && {gasTank:{...row.gasTank,stage:uncertain ? "pending" : "paused"}}),
      error:uncertain ? "Broadcast unconfirmed. Check Activity." : "Skipped after interrupted swap"});
  }
}
