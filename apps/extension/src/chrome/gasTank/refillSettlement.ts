import { destinationUsdc } from "./relayPolicy";
import { zeroAddress, formatUnits, getAddress, parseAbi, type Hex } from "viem";
import { getGasClient } from "../gas/client";
import { removePendingUserOperation } from "../feePayment/pendingOperations";
import { permit2 } from "./baseQuote";
import { baseStatus } from "./baseRefill";
import { refillCredit } from "./bridgeRefund";
import { netTokenCredit, tankCredit } from "./fundingProof";
import { BASE, USDC } from "./policy";
import { relayStatus } from "./relay";
import type { Observation } from "./refillJournal";
import type { GasTankHistoryMeta } from "../history/gasTankTypes";

// A local timeout cannot prove a lost submission failed. Check the actual
// authorization on finalized Base state after its signed validity window.
export async function expiredUnused(job:Observation) {
  if (!job.validBefore || !job.authorizationNonce || Date.now() <= job.validBefore * 1000) return false;
  const client = await getGasClient(BASE);
  if (!client || await client.getChainId() !== BASE) return false;
  const block = await client.getBlock({blockTag:"finalized"});
  if (typeof block.number !== "bigint" || typeof block.timestamp !== "bigint" || block.timestamp <= BigInt(job.validBefore)) return false;
  if (job.baseOp) {
    const nonce = BigInt(job.authorizationNonce);
    const bits = await client.readContract({address:permit2,blockNumber:block.number,
      abi:parseAbi(["function nonceBitmap(address,uint256) view returns (uint256)"]),
      functionName:"nonceBitmap",args:[job.tank,nonce >> 8n]});
    return (bits & (1n << (nonce & 255n))) === 0n;
  }
  return !(await client.readContract({address:USDC,blockNumber:block.number,
    abi:parseAbi(["function authorizationState(address,bytes32) view returns (bool)"]),
    functionName:"authorizationState",args:[job.tank,job.authorizationNonce as Hex]}));
}

async function refund(hash:Hex,job:Observation,meta:GasTankHistoryMeta,chainId:number,sender:string) {
  const base = await getGasClient(BASE);
  if (!base || await base.getChainId() !== BASE) return "waiting";
  const receipt = await base.getTransactionReceipt({hash}).catch(()=>null);
  if (receipt?.status === "success" && receipt.transactionHash === hash) {
    const returned = tankCredit(receipt.logs,job.tank);
    if (returned <= 0n || returned > BigInt(job.debit)) return "waiting";
    meta.refundUsdc = formatUnits(returned,6);
  } else {
    const client = await getGasClient(chainId);
    if (!client || await client.getChainId() !== chainId) return "waiting";
    const dest = await client.getTransactionReceipt({hash});
    if (dest.status !== "success" || dest.transactionHash !== hash) return "waiting";
    const approved = job.refund;
    if (approved && (approved.chainId !== chainId || approved.recipient.toLowerCase() !== sender.toLowerCase()))
      return "waiting";
    const token = destinationUsdc(chainId);
    // Legacy observations omitted the refund leg. Accept only the same two
    // assets permitted by quote verification, credited to the original sender.
    const returned = token && (!approved || approved.currency.toLowerCase() === token.toLowerCase())
      ? netTokenCredit(dest.logs,token,sender) : 0n;
    if (returned > 0n && returned <= BigInt(job.debit)) {
      meta.refundDestinationUsdc = formatUnits(returned,6);
    } else {
      if (approved && approved.currency !== zeroAddress) return "waiting";
      const paid = await refillCredit(chainId,hash,dest.blockHash,sender);
      if (!paid || paid <= 0n) return "waiting";
      meta.refundNative = formatUnits(paid,18);
    }
  }
  meta.refundHash = hash;
  return "failed";
}

async function checkedReceipt(chainId:number, hash:Hex) {
  const client = await getGasClient(chainId);
  if (!client || await client.getChainId() !== chainId) return;
  const receipt = await client.getTransactionReceipt({hash});
  return {client, receipt};
}

export async function observeRefill(job:Observation, meta:GasTankHistoryMeta, chainId:number, sender:string) {
  const status = await (job.baseOp ? baseStatus(job.baseOp,job.tank,job.id,job.baseNonce,job.validBefore) : relayStatus(job.requestId))
    .catch(error => { if (!job.validBefore || Date.now() <= job.validBefore*1000) throw error; return null; });
  if (!status?.source && !meta.sourceTxHash) {
    if (await expiredUnused(job)) {
      if (job.baseOp) await removePendingUserOperation(job.id);
      return "failed";
    }
    return "waiting";
  }
  if (!status) return "waiting";
  if (status.source && meta.sourceTxHash && status.source !== meta.sourceTxHash) return "waiting";
  const source = status.source ?? meta.sourceTxHash as Hex;
  const [debit, delivery] = await Promise.all([
    "debit" in status && status.debit ? status.debit : checkedReceipt(BASE,source).then(r => r?.receipt),
    chainId !== BASE && status.destination
      ? checkedReceipt(chainId,status.destination).catch(() => undefined) : undefined,
  ]);
  if (!debit || debit.transactionHash !== source) return "waiting";
  if (debit.status === "reverted" || (job.baseOp && status.failed)) {
    meta.sourceTxHash = source;
    return "failed";
  }
  if (debit.status !== "success") return "waiting";
  const charge = -tankCredit(debit.logs,job.tank) - BigInt(job.debit);
  if (charge < 0n || charge > BigInt(job.baseMaxFee ?? "0")) return "waiting";
  meta.sourceTxHash = source;
  if (job.baseOp) meta.baseGasUsd = formatUnits(charge,6);
  if ("refundPending" in status && status.refundPending)
    return status.refund ? refund(status.refund,job,meta,chainId,sender) : "waiting";
  if (status.failed) return "failed";
  if (!status.destination) return "waiting";
  const receipt = chainId === BASE ? debit : delivery?.receipt;
  if (!receipt || receipt.status !== "success" || receipt.transactionHash !== status.destination) return "waiting";
  // Base's checked atomic cleanup enforces the minimum. Across chains use
  // transaction evidence first, then the delivery block on non-tracing RPCs.
  if (!job.baseOp) {
    if (!delivery) return "waiting";
    const {client} = delivery;
    const credit = await refillCredit(chainId,status.destination,receipt.blockHash,sender).catch(()=>undefined);
    const received = credit ?? await client.getBalance({address:getAddress(sender),blockNumber:receipt.blockNumber}) - BigInt(job.before);
    if (received < BigInt(meta.wei!)) return meta.expired ? "failed" : "waiting";
  }
  meta.destinationTxHash = status.destination;
  return "delivered";
}
