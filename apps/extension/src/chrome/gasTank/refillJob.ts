import { isTransactionBroadcastRejected } from "../localSigning/broadcastRejection";
import { isHardwareAccountType } from "../hardware/accountCapabilities";
import { signBeforeRefill, matchesDeviceApproval, broadcastDeviceApproval } from "./hardware";
import { restoreResult } from "./restoreResult";
import { interruptSequence } from "./sequence";
import { authorizeCross } from "./crossDapp";
import { createCrossDappBatchResultRoute } from "../crossDappBatch/resultRoute";
import { maximumGasCost, type GroupGas as GasOverrides } from "@/constants/gasTank";
import { formatUnits, type Hex } from "viem";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import { validatePendingRequestAuthorization } from "../requests/pendingRequestLifecycle";
import { RefillReadPending, tankError } from "./errors";
import { observeRefill } from "./refillSettlement";
import { clearUnsent, checkpoint, observations, senderBusy, tankBusy, type Observation } from "./refillJournal";
import { reconcileDetached } from "./detachedRefill";
import { executeGroup, groupHistory, family, failOriginal, takeRequest, stillPending } from "./groupExecution";
import type { Group } from "./groupReview";
import { type PendingTxRequest } from "../requests/pendingTxStorage";
import { beginPendingRequestEffectLease, type PendingRequestEffectLease } from "../requests/pendingRequestResolution";
import { processLocalTransactionInBackground, type LocalSigningAccount } from "../transactions/localExecution";
import { approvedSigner, signLocalRefill } from "./preSigned";
import { processingTxIds } from "../transactions/runtime";
import { withStorageLock } from "../storageLock";
import { addTxToHistory, discardUnbroadcastTx, getTxById, updateTxInHistory } from "../txHistoryStorage";
import type { GasTankHistoryMeta } from "../history/gasTankTypes";
import { withdrawalState } from "./review";
import { clearTankBalance, readTankUsdc } from "./balance";
import { basePricing, prepareBaseRefill } from "./baseRefill";
import { BASE } from "./policy";
import { PREFIX } from "./execute";
import { postPermit } from "./relay";
import { consumeRefill, validateOriginal } from "./refillReview";
import { assertTank, authorizeRefill, checkRefillSource } from "./snapshot";

import { REFILL_ALARM_MINUTES, refillKey as keyFor, REFILL_PREFIX as prefix } from "./refillKey";
const APPROVAL_MS = 120_000;
const running = new Set<string>();
const polls = new Map<string, ReturnType<typeof setTimeout>>();

// Timers are a fast path. Each wake-up acquires the normal recovery lease and
// re-reads the session checkpoint. Chrome alarms cover worker suspension.
function schedulePoll(job: Job) {
  const key = keyFor(job.meta.tank);
  if (job.meta.expired) return;
  const id = job.pending.id;
  const now = Date.now();
  const remaining = Math.max(0, job.expiresAt - now);
  const elapsed = now - job.started;
  const delay = elapsed < 1000 ? 600 : elapsed < 3000 || remaining < 5000 ? 1100 :
    elapsed < 10000 ? 2000 : 4000;
  const timer = setTimeout(() => {
    if (polls.get(key) !== timer) return;
    polls.delete(key);
    void recoverRefill(key, id).catch(() => { /* Alarm recovery remains active. */ });
  }, Math.min(delay, remaining));
  polls.set(key, timer);
}

type Job = {
  refund?: Observation["refund"];
  tankSeedId?: string;
  deviceApproval?: Hex;
  signedCalls?: Hex[];
  validBefore?: number; authorizationNonce?: string; leg?: number; group?: Group; pending: PendingTxRequest; gas: GasOverrides; nonce: number; rpcUrl: string;
  baseOp?: Hex; baseNonce?: Hex; baseMaxFee?: string; debit: string; before: string; expiresAt: number; started: number; requestId: Hex;
  meta: GasTankHistoryMeta & { tank: Hex; wei: string };
  step: "prepared" | "submitted" | "broadcasting";
};
function observation(job:Job):Observation {
  const {requestId,before,debit,baseOp,baseNonce,baseMaxFee,step} = job;
  const review = job.group?.review;
  const route = review?.kind === "crossDapp" ? createCrossDappBatchResultRoute(review.snapshot) : undefined;
  const reservation = {
    sender: job.pending.tx.from.toLowerCase(), chainId: job.pending.tx.chainId, first: job.nonce,
    // A self-sponsored delegation consumes the next nonce as well.
    last: job.nonce + (job.gas.legs?.length ?? 1) - 1 + (review?.delegation?.needsAuth ? 1 : 0),
  };
  return {approvalExpiresAt:job.expiresAt,reservation:job.meta.expired ? undefined : reservation,refund:job.refund,internal:review?.kind === "swap",validBefore:job.validBefore,authorizationNonce:job.authorizationNonce,id:job.pending.id,route,sequenceLength:job.gas.legs?.length,leg:job.leg,batch:job.group?.review.kind === "batch",tank:job.meta.tank,requestId,before,debit,baseOp,baseNonce,baseMaxFee,step};
}
async function save(job:Job) {
  await checkpoint(observation(job));
  await chrome.storage.session.set({[keyFor(job.meta.tank)]:job});
}
async function forget(job: Job) {
  const key = keyFor(job.meta.tank);
  await chrome.storage.session.remove(key);
  await chrome.alarms.clear(key);
  await checkpoint(observation(job),true);
}
async function stage(job: Job, value: GasTankHistoryMeta["stage"]) {
  job.meta.stage = value;
  await updateTxInHistory(job.pending.id, {gasTank: {...job.meta}});
}
async function stop(job: Job, delivered: boolean, reason?: string) {
  const id = job.pending.id;
  const expired = job.meta.expired || (delivered && !reason && Date.now() >= job.expiresAt);
  const error = reason ?? (expired && delivered ? "Transaction expired after refill" :
    delivered ? "Couldn’t verify the transaction after refill." : "Refill not delivered");
  if (!job.meta.expired) await failOriginal(id,error,observation(job));
  await updateTxInHistory(id, {status: "failed", completedAt: Date.now(), error,
    gasTank: {...job.meta, expired, stage: delivered ? "paused" : "failed"}});
  await forget(job);
}

async function reconcile(job: Job, lease: PendingRequestEffectLease) {
  const {pending, meta} = job;
  const row = await getTxById(pending.id);
  if (job.step === "prepared") await clearUnsent(observation(job));
  if (!row || row.status !== "processing" || row.txHash || row.gasTank?.tank !== meta.tank)
    return forget(job);
  // Never retry a possibly dispatched transaction or resubmit a permit.
  if (job.step === "broadcasting") return;
  if (job.step === "prepared") return stop(job,false);
  if (Date.now() - job.started > 30000 && meta.stage === "refilling") {
    await stage(job,"delayed");
    await save(job);
  }
  if ((job.deviceApproval || job.signedCalls) && Date.now() >= job.expiresAt) {
    delete job.deviceApproval;
    delete job.signedCalls;
    await save(job);
  }
  if (Date.now() >= job.expiresAt && meta.destinationTxHash) return stop(job,true);
  if (Date.now() >= job.expiresAt && !meta.expired) {
    await failOriginal(pending.id,"Transaction expired while refilling",observation(job));
    meta.expired = true;
    await stage(job,"delayed");
    await save(job);
  }
  if (!meta.destinationTxHash) {
    const previous = meta.sourceTxHash;
    const result = await observeRefill(observation(job),meta,pending.tx.chainId,pending.tx.from)
      .catch(() => "waiting" as const);
    if (result === "failed") return stop(job,false);
    if (previous !== meta.sourceTxHash || result === "delivered") {
      await save(job);
      await stage(job,meta.stage);
    }
    if (result === "waiting") return schedulePoll(job);
  }
  if (meta.expired || Date.now() >= job.expiresAt) return stop(job,true);
  // Lock clears credentials, but the session approval and its public settlement record
  // must both still belong to this request. Neither one can recreate the other.
  const checkCheckpoint = async () => {
    const key = keyFor(meta.tank);
    const [records,session] = await Promise.all([observations(),chrome.storage.session.get(key)]);
    const record = records[key];
    const active = session[key] as Job | undefined;
    if (!active || active.pending.id !== pending.id || active.requestId !== job.requestId ||
        active.step !== job.step || active.expiresAt !== job.expiresAt ||
        !Number.isSafeInteger(job.expiresAt) || !Number.isSafeInteger(job.started) ||
        job.expiresAt > Math.min(job.started + APPROVAL_MS, job.group?.deadline ?? Infinity))
      throw Error("Refill approval changed");
    if (!record || record.id !== pending.id || record.requestId !== job.requestId ||
        record.tank !== meta.tank || record.step !== job.step || !job.tankSeedId) throw Error("Refill approval changed");
    await checkRefillSource(pending.accountId!,job.tankSeedId);
  };
  let source;
  try {
    await checkCheckpoint();
    if (row.tx.nonce !== undefined && row.tx.nonce !== job.nonce + (job.gas.legs?.length ?? 1) - 1)
      throw Error("Nonce changed");
    source = await validateOriginal(pending,job.gas,job.nonce,BigInt(meta.wei),true,job.group,job.rpcUrl);
  } catch (error) {
    if (Date.now() >= job.expiresAt) return stop(job,true);
    if (error instanceof RefillReadPending) return schedulePoll(job);
    return stop(job,true,tankError(error,"Couldn’t verify the transaction after refill."));
  }
  const raw = job.deviceApproval;
  const device = isHardwareAccountType(source.account.type);
  const signer = !device && !raw && job.signedCalls
    ? await approvedSigner(job,source,job.signedCalls,checkCheckpoint).catch(() => undefined) : undefined;
  if (device) {
    if (!raw || job.group || job.signedCalls || !await matchesDeviceApproval(raw,job).catch(()=>false))
      return stop(job,true,"Couldn’t verify the hardware wallet approval.");
  } else if (!signer) return stop(job,true,"Couldn’t verify the signed transaction.");
  if (Date.now() >= job.expiresAt) return stop(job,true);
  delete job.deviceApproval;
  delete job.signedCalls;
  meta.broadcastAt = Date.now();
  await save({...job,step:"broadcasting"});
  await stage(job,"broadcasting");
  job.step = "broadcasting";
  if (raw) {
    try {
      if (!await broadcastDeviceApproval(raw,job,source,checkCheckpoint))
        return await stop(job,true,Date.now() >= job.expiresAt ? undefined : "The transaction authorization changed.");
    } catch (error) {
      if (isTransactionBroadcastRejected(error)) return await stop(job,true,error.message);
      throw error;
    } finally { lease.release(); }
  } else if (job.group) await executeGroup(job.group,signer!,lease,job,async index => {
    job.leg = index;
    await save(job);
  });
  else await processLocalTransactionInBackground(pending.id,pending,source.account as LocalSigningAccount,signer!,
    row.functionName,job.gas,lease,undefined,job.nonce,null,null,null,job.expiresAt);
  const updated = await getTxById(pending.id);
  if (updated?.gasTank?.stage === "broadcasting") {
    const unsent = updated.status === "failed" && !updated.txHash && !updated.broadcastUncertain;
    if (unsent && (updated.completedAt ?? Date.now()) >= job.expiresAt) job.meta.expired = true;
    await stage(job,unsent ? "paused" : updated.status === "success" ? "confirmed" : "pending");
  }
  await forget(job);
}

async function drive(job: Job, lease: PendingRequestEffectLease, start?: () => Promise<void>) {
  const key = keyFor(job.meta.tank);
  running.add(key);
  try {
    if (start) {
      try { await start(); }
      catch { if (job.step === "prepared") return await stop(job,false); }
    }
    await reconcile(job,lease);
  } finally {
    running.delete(key);
    processingTxIds.delete(job.pending.id);
    if (job.step !== "broadcasting") lease.release();
  }
}

export async function recoverRefill(key: string, expectedId?: string) {
  if (!key.startsWith(prefix) || running.has(key)) return;
  const job: Job = (await chrome.storage.session.get(key))[key];
  if (expectedId && job?.pending.id !== expectedId) return;
  if (!job) {
    const entry = (await observations())[key];
    if (running.has(key)) return;
    if (!entry) return chrome.alarms.clear(key);
    running.add(key);
    try {
      await withStorageLock(PREFIX + entry.tank, async () => {
        if ((await chrome.storage.session.get(key))[key] || (await observations())[key]?.id !== entry.id) return;
        await reconcileDetached(entry);
      });
    } finally { running.delete(key); }
    return;
  }
  if (running.has(key) || key !== keyFor(job.meta.tank) || processingTxIds.has(job.pending.id)) return;
  const record = (await observations())[key];
  if (running.has(key) || processingTxIds.has(job.pending.id)) return;
  if (!record || record.id !== job.pending.id || record.requestId !== job.requestId) {
    // A wallet reset removes the durable checkpoint. Never revive its approval.
    if (!record) await chrome.storage.session.remove(key);
    return;
  }
  const lease = beginPendingRequestEffectLease(family(job.group),job.pending.id);
  if (!lease) return;
  clearTimeout(polls.get(key));
  polls.delete(key);
  processingTxIds.add(job.pending.id);
  if (job.step === "broadcasting") {
    // Crash at an ambiguous broadcast boundary. Keep the original hash if known.
    try {
      await interruptSequence(record);
      const row = await getTxById(job.pending.id);
      await restoreResult(record,row);
      if (row?.status === "processing" && !row.txHash) {
        const error = "Broadcast unconfirmed. Check the network before retrying.";
        await updateTxInHistory(row.id,{status:"failed",error,broadcastUncertain:true,gasTank:{...job.meta,stage:"pending"}});
        await failOriginal(row.id,error,observation(job));
      }
      await forget(job);
    } finally { lease.release(); processingTxIds.delete(job.pending.id); }
    return;
  }
  await drive(job,lease);
}

export async function acceptRefill(id: string, pending: PendingTxRequest, gas: GasOverrides, nonce?: number,
  functionName?: string, group?: Group) {
  const q = await consumeRefill(id,pending,group);
  const {tank, intent} = q;
  if (q.intent.usd !== q.floor && maximumGasCost(gas) !== BigInt(q.maximum)) throw Error("Refresh gas");
  if (await tankBusy(tank.address)) throw Error("Tank busy");
  // Serialize preparation across tanks before reading a nonce or prompting a device.
  // The durable journal takes over once this block hands off the signed job.
  const sender = pending.tx.from.toLowerCase();
  return withStorageLock("refill-sender:" + intent.chainId + ":" + sender, async () => {
    if (await senderBusy(sender,intent.chainId)) throw Error("Refill nonce reserved");
    await assertTank(tank);
    if (Date.now() >= q.expiresAt) throw Error("Refresh quote");
    const device = await signBeforeRefill(q,gas,nonce);
    const key = keyFor(tank.address);
    return withStorageLock(PREFIX + tank.address, async () => {
      if (await tankBusy(tank.address) || await getTxById(pending.id))
        throw Error("Already pending");
      // A Base swap already needs live USDC, allowance and nonce data. Use that
      // same snapshot here and still re-read it after Pimlico prepares the operation.
      if (intent.chainId === BASE) clearTankBalance();
      const [source, funds] = await Promise.all([
        validateOriginal(pending,gas,device?.nonce ?? nonce,BigInt(intent.wei),false,group),
        intent.chainId === BASE ? withdrawalState(tank) : readTankUsdc(tank.address,() => assertTank(tank)),
      ]);
      if (device && source.rpcUrl !== device.rpcUrl) throw Error("Network changed");
      if ((typeof funds === "bigint" ? funds : funds.balance) < q.amount) throw Error("Insufficient USDC");
      const {getPendingUserOperations} = await import("../feePayment/pendingOperations");
      if ((await getPendingUserOperations()).some(p =>
            p.chainId === 8453 && p.sender.toLowerCase() === tank.address.toLowerCase())) throw Error("Tank busy");
      const [signed, pricing, signedCalls] = await Promise.all([
        authorizeRefill(tank,q.raw,intent,q.expiresAt),
        intent.chainId === BASE ? basePricing() : undefined,
        device ? undefined : signLocalRefill(q,gas,source),
      ]);
      await assertTank(tank);

      const batch = signed.basePermit && pricing && typeof funds !== "bigint"
        ? await prepareBaseRefill(q,signed.basePermit,funds,pricing) : undefined;
      if (!!batch !== (intent.chainId === BASE)) throw Error("Refill route changed");
      const started = Date.now();
      const job: Job = {
        refund:q.refundCurrency ? {chainId:intent.chainId,recipient:intent.recipient,currency:q.refundCurrency} : undefined,
        tankSeedId: tank.group, deviceApproval:device?.raw, signedCalls, validBefore:q.validBefore,authorizationNonce:q.authorizationNonce,group, pending, gas, nonce:source.nonce, rpcUrl: source.rpcUrl, before:String(source.balance),
        baseOp:batch?.hash, baseNonce:batch?.nonce, baseMaxFee:batch?.maxFee.toString(), debit:String(q.amount-q.gasCap), started, expiresAt: Math.min(started + APPROVAL_MS,group?.deadline ?? Infinity), requestId:q.requestId, step:"prepared",
        meta: { stage:"refilling", tankName:tank.permission?.tankName, refillUsd:intent.usd, relayFeeUsd:formatUnits(q.fee,6),
          tank:tank.address, wei:intent.wei } };
      const lease = beginPendingRequestEffectLease(family(group),pending.id);
      if (!lease) throw Error("Wallet reset");
      try {
        await chrome.alarms.create(key,{ periodInMinutes: REFILL_ALARM_MINUTES });
        await save(job);
        await addTxToHistory({...groupHistory(group),id:pending.id, tx:{...pending.tx, nonce:source.nonce + (gas.legs?.length ?? 1) - 1, gas:gas.gasLimit,
          maxFeePerGas:gas.maxFeePerGas,maxPriorityFeePerGas:gas.maxPriorityFeePerGas}, status:"processing", createdAt:started,
          chainId:intent.chainId, chainName:pending.chainName, origin:pending.origin, favicon:pending.favicon,
          parentBundleId:pending.parentBundleId,bundleIndex:pending.bundleIndex,
          accountId:pending.accountId, accountType:pending.accountType, gasTank:job.meta, functionName});
        try {
          await assertTank(tank);
          await takeRequest(pending.id,group);
        } catch (error) {
          // A failed queue write leaves the request available for another review.
          // If removal committed before a later effect failed, resolve its caller.
          try {
            if (group?.review.kind === "crossDapp") {
              // failCross leaves callers alone if the draft is still staged.
              await failOriginal(pending.id,"Request handoff failed",observation(job));
            } else if (!await stillPending(pending.id,group)) {
              await failOriginal(pending.id,"Request handoff failed",{batch:group?.review.kind === "batch"});
            }
          } finally {
            await discardUnbroadcastTx(pending.id,{tank:tank.address,started});
          }
          throw error;
        }
      } catch (error) {
        lease.release();
        await forget(job);
        throw error;
      }
      // The signed job now owns this request. Later permission edits affect new
      // refills only. Never look up a replacement tank during submission.
      const check = async () => {
        await checkRefillSource(tank.accountId, tank.group);
        assertCurrentMasterAuthorization(tank.epoch);
        const auth = group?.review.kind === "crossDapp" ? {authorized:await authorizeCross(group.review)}
          : await validatePendingRequestAuthorization(group ? "batchTransaction" : "transaction",group?.batch ?? pending);
        if (!auth.authorized || await stillPending(pending.id,group) || Date.now() >= Math.min(job.expiresAt,q.expiresAt)) throw Error("Expired");
      };
      void drive(job,lease,async () => {
        await check();
        if (batch) {
          await batch.submit(async () => {
            await save({...job,step:"submitted"});
            await check();
            return () => {
              assertCurrentMasterAuthorization(tank.epoch);
              if (Date.now() >= Math.min(job.expiresAt,q.expiresAt)) throw Error("Expired");
            };
          });
          job.step = "submitted";
          return;
        }
        if (!signed.authorization || !signed.funding) throw Error("Missing authorization");
        await postPermit(q.requestId,"multicall-authorization",signed.authorization);
        await check();
        await save({...job,step:"submitted"});
        await check();
        job.step = "submitted";
        await postPermit(q.requestId,"eip3009",signed.funding);
      }).catch(() => { /* Alarm reconciles uncertain outcomes without resubmission. */ });
      return {success:true};
    });
  });
}
