import { formatUnits, isAddress, isHash } from "viem";
import type { CompletedTransaction } from "../history/types";
import { fetchRpcResult } from "../network/rpcClient";
import { getStoredRpcUrl } from "@/lib/chains";
import { netTokenCredit } from "./fundingProof";

type Trace = { type?: string; to?: string; from?: string; value?: string; error?: string; calls?: Trace[] };

// Count actual value transfers only. DELEGATECALL inherits a value without moving it.
function nativeCredit(frame: Trace, payer: string, depth = 0): bigint {
  if (!frame?.type || depth > 64) throw Error("Incomplete trace");
  if (frame.error) return 0n;
  let amount = 0n;
  if (["CALL","CREATE","CREATE2","SELFDESTRUCT"].includes(frame.type)) {
    const value = BigInt(frame.value ?? "0");
    if (frame.to?.toLowerCase() === payer) amount += value;
    if (frame.from?.toLowerCase() === payer) amount -= value;
  }
  for (const child of frame.calls ?? []) amount += nativeCredit(child,payer,depth+1);
  return amount;
}

export async function verifyBridgeRefund(tx: CompletedTransaction, rpcUrl: string, read = fetchRpcResult) {
  const input = tx.swapMeta?.tankFunding?.input;
  const hash = tx.bridge?.refundTxHash;
  const payer = tx.tx.from.toLowerCase();
  if (!input || !hash || !isHash(hash) || !isAddress(payer) || tx.bridge?.sourceChainId !== tx.chainId ||
      !tx.txHash || hash.toLowerCase() === tx.txHash.toLowerCase() ||
      tx.bridge.sourceTxHash?.toLowerCase() !== tx.txHash.toLowerCase()) return;
  const rpc = (method:string, params:unknown[]) => read(rpcUrl,method,params,{
    allowPrivateWithoutOrigin:true,timeoutMs:4500,maxResponseBytes:512000,
  });
  const chain = await rpc("eth_chainId",[]);
  if (typeof chain !== "string" || Number(chain) !== tx.chainId) return;
  const receipt = await rpc("eth_getTransactionReceipt",[hash]) as {
    status:string; transactionHash:string; logs:Parameters<typeof netTokenCredit>[0]; blockHash:string;
  } | null;
  if (receipt?.status !== "0x1" || receipt.transactionHash?.toLowerCase() !== hash.toLowerCase() ||
      !isHash(receipt.blockHash)) return;
  let returned: bigint;
  if (input.token === "native") {
    const credit = await nativeTransfer(rpc,hash,receipt.blockHash,payer);
    if (credit === undefined) return;
    returned = credit;
  } else {
    if (!isAddress(input.token) || !Array.isArray(receipt.logs)) return;
    returned = netTokenCredit(receipt.logs,input.token,payer);
  }
  if (returned <= 0n || returned > BigInt(input.amount)) return;
  return {hash, amount:formatUnits(returned,input.decimals), symbol:tx.swapMeta!.sellTokenSymbol};
}

export async function readBridgeRefund(tx: CompletedTransaction) {
  try {
    const url = await getStoredRpcUrl(tx.chainId);
    if (url) return await verifyBridgeRefund(tx,url);
  } catch { /* A provider report alone does not establish delivery. */ }
}


async function nativeTransfer(rpc:(method:string,params:unknown[])=>Promise<unknown>,hash:string,blockHash:string,payer:string) {
    const transfer = await rpc("eth_getTransactionByHash",[hash]) as {
      hash:string; blockHash:string; from:string; to:string; value:string;
    } | null;
    if (transfer?.hash?.toLowerCase() !== hash.toLowerCase() || transfer.blockHash !== blockHash ||
        transfer.from.toLowerCase() === payer) return;
    if (transfer.to?.toLowerCase() === payer) return BigInt(transfer.value);
    const trace = await rpc("debug_traceTransaction",[hash,{tracer:"callTracer",timeout:"3s"}]) as Trace;
    if (trace?.from?.toLowerCase() !== transfer.from.toLowerCase() ||
          trace.to?.toLowerCase() !== transfer.to.toLowerCase()) return;
    return nativeCredit(trace,payer);
}

export async function refillCredit(chainId:number,hash:string,blockHash:string,recipient:string) {
  if (!isHash(blockHash)) return;
  const url = await getStoredRpcUrl(chainId);
  if (!url) return;
  const rpc = (method:string,params:unknown[]) => fetchRpcResult(url,method,params,{
    allowPrivateWithoutOrigin:true,timeoutMs:4500,maxResponseBytes:512000,
  });
  if (Number(await rpc("eth_chainId",[])) !== chainId) return;
  return nativeTransfer(rpc,hash,blockHash,recipient.toLowerCase());
}
