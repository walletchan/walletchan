import { isTransactionBroadcastRejected } from "../localSigning/broadcastRejection";
import { getAddress, parseTransaction, recoverTransactionAddress, serializeTransaction, type Hex } from "viem";
import { isRawForceInclusionAccount } from "../accounts/accountTypePolicy";
import { isHardwareAccountType } from "../hardware/accountCapabilities";
import { createRawForceInclusionSigner } from "../forceInclusion/rawSigner";
import { reserveNonce, releaseUnusedNonce } from "../forceInclusion/nonceManager";
import { startReceiptPolling } from "../forceInclusion/receiptPoller";
import { broadcastSerializedTransaction } from "../localSigning/transactionBroadcast";
import { requireOrdinarySigner } from "../rescue/ordinarySigner";
import { activeAbortControllers, writeResultToStorage } from "../transactions/runtime";
import { capturePendingRequestAuthorizationCommitSnapshot, validatePendingRequestAuthorization } from "../requests/pendingRequestLifecycle";
import { getPendingTxRequestById, type PendingTxRequest } from "../requests/pendingTxStorage";
import { updateTxInHistory } from "../txHistoryStorage";
import { withStorageLock, WALLET_SECRET_OPERATION_LOCK_KEY } from "../storageLock";
import { validateOriginal, type RefillReview } from "./refillReview";
import { assertTank } from "./snapshot";
import type { GroupGas } from "@/constants/gasTank";

type Original = { pending: PendingTxRequest; gas: GroupGas; nonce: number };
type Validated = Awaited<ReturnType<typeof validateOriginal>>;

function envelope({pending:{tx},gas,nonce}:Original) {
  return {type:"eip1559",chainId:tx.chainId,nonce,to:getAddress(tx.to!),data:(tx.data || "0x") as Hex,
    value:BigInt(tx.value ?? 0),gas:BigInt(gas.gasLimit),maxFeePerGas:BigInt(gas.maxFeePerGas),
    maxPriorityFeePerGas:BigInt(gas.maxPriorityFeePerGas)} as const;
}

// Reconstruct the exact reviewed transaction even when resuming after worker suspension.
export async function matchesDeviceApproval(raw:Hex, original:Original) {
  const tx = parseTransaction(raw);
  if (tx.type !== "eip1559" || !tx.r || !tx.s || tx.yParity === undefined) return false;
  const expected = serializeTransaction(envelope(original), {r:tx.r,s:tx.s,yParity:tx.yParity});
  return expected === raw && await recoverTransactionAddress({serializedTransaction:expected}) === getAddress(original.pending.tx.from);
}

export async function signBeforeRefill(q:RefillReview, gas:GroupGas, nonce?:number) {
  const {pending,tank,intent} = q;
  if (!isHardwareAccountType(pending.accountType)) return;
  if (q.group || gas.legs) throw Error("Invalid request");
  const source = await validateOriginal(pending,gas,nonce,BigInt(intent.wei),false);
  const account = source.account;
  if (!isRawForceInclusionAccount(account) || !isHardwareAccountType(account.type)) throw Error("No eligible account");
  await assertTank(tank);
  const authorization = await capturePendingRequestAuthorizationCommitSnapshot(pending);
  const controller = new AbortController();
  activeAbortControllers.set(pending.id,controller);
  const original = {pending,gas,nonce:source.nonce};
  try {
    const signer = await createRawForceInclusionSigner({account,opId:pending.id,signal:controller.signal});
    if (Date.now() >= q.expiresAt) throw Error("Quote expired");
    if (!authorization.isCurrent()) throw Error("Request changed");
    const raw = await signer.signChild(envelope(original)).catch(()=>{ throw Error("Device signing failed"); });
    if (!await matchesDeviceApproval(raw,original)) throw Error("Device signing failed");
    await signer.assertAvailable();
    await assertTank(tank);
    if (Date.now() >= q.expiresAt) throw Error("Quote expired");
    if (JSON.stringify(await getPendingTxRequestById(pending.id)) !== JSON.stringify(pending) ||
        controller.signal.aborted || !authorization.isCurrent())
      throw Error("Request changed");
    return {raw,nonce:source.nonce,rpcUrl:source.rpcUrl};
  } finally { activeAbortControllers.delete(pending.id); }
}

export async function broadcastDeviceApproval(raw:Hex, job:Original & {expiresAt:number}, source:Validated, checkCheckpoint:()=>Promise<void>) {
  const {id,tx} = job.pending;
  const result = await withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY,async()=>{
    await requireOrdinarySigner(tx.from,tx.chainId);
    await checkCheckpoint();
    const auth = await capturePendingRequestAuthorizationCommitSnapshot(job.pending);
    if (!(await validatePendingRequestAuthorization("transaction",job.pending)).authorized) return;
    if (!auth.isCurrent() || Date.now() >= job.expiresAt) return;
    reserveNonce(tx.from,tx.chainId,job.nonce);
    try {
      return await broadcastSerializedTransaction(source.client,raw,{chainId:tx.chainId,supportsSyncSend:false});
    } catch (error) {
      if (isTransactionBroadcastRejected(error)) releaseUnusedNonce(tx.from,tx.chainId,job.nonce);
      throw error;
    }
  });
  if (!result) return false;
  await updateTxInHistory(id,{status:"pending",txHash:result.txHash,broadcastUncertain:!!result.broadcastUncertain});
  startReceiptPolling(id,result.txHash,tx.chainId);
  await writeResultToStorage("txResult:"+id,{success:true,txHash:result.txHash});
  return true;
}
