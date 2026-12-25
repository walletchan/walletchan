import type { Hex } from "viem";
import { withStorageLock } from "../storageLock";
import { refillKey } from "./refillKey";

// Receipt observation only. No request payload, signing capability or RPC URL
// survives the browser session. The original transaction stays in Activity.
export type Observation = {
  refund?: { chainId: number; recipient: string; currency: string };
  route?: import("../crossDappBatch/resultRoute").CrossDappBatchResultRoute;
  internal?: boolean; validBefore?: number; authorizationNonce?: string;
  approvalExpiresAt?: number;
  reservation?: { sender: string; chainId: number; first: number; last: number };
  sequenceLength?: number; leg?: number;
  id: string; batch?: boolean; tank: Hex; requestId: Hex; before: string; debit: string;
  baseOp?: Hex; baseNonce?: Hex; baseMaxFee?: string; step: "prepared" | "submitted" | "broadcasting";
};
const storageKey = "gasTankObservations";
export async function observations(): Promise<Record<string,Observation>> {
  return (await chrome.storage.local.get(storageKey))[storageKey] ?? {};
}

function activeReservation(entry: Observation) {
  if (entry.step !== "broadcasting" && entry.approvalExpiresAt !== undefined && entry.approvalExpiresAt <= Date.now())
    return undefined;
  return entry.reservation;
}

// A sender can move to another tank while its approved call awaits delivery.
export async function senderBusy(sender: string, chainId: number) {
  return Object.values(await observations()).some(entry => {
    const r = activeReservation(entry);
    return r && r.sender === sender.toLowerCase() && r.chainId === chainId;
  });
}

export async function tankBusy(tank:string) {
  const key = refillKey(tank);
  return !!((await chrome.storage.session?.get(key))?.[key] || (await observations())[key]);
}

export function checkpoint(entry:Observation, remove = false) {
  return withStorageLock(storageKey, async () => {
    const all = await observations();
    const key = refillKey(entry.tank);
    if (all[key] && all[key].id !== entry.id) throw Error("Another refill is pending");
    if (remove) delete all[key];
    else {
      // Commit the entire range under the same lock as the durable checkpoint.
      // Another tank can be assigned while this sender is waiting for delivery.
      const range = activeReservation(entry);
      if (range && Object.entries(all).some(([other, candidate]) => {
        const r = activeReservation(candidate);
        return other !== key && r && r.chainId === range.chainId && r.sender === range.sender &&
          r.first <= range.last && range.first <= r.last;
      })) throw Error("Refill nonce reserved");
      all[key] = entry;
    }
    await chrome.storage.local.set({[storageKey]:all});
  });
}


// Older workers could persist the Pimlico record before the submission
// checkpoint. Only this exact prepared operation can be discarded.
export async function clearUnsent(entry: Observation) {
  if (entry.step !== "prepared" || !entry.baseOp) return;
  const {getPendingUserOperations,removePendingUserOperation} = await import("../feePayment/pendingOperations");
  if ((await getPendingUserOperations()).some(op => op.family === "gasTankRefill" &&
      op.txId === entry.id && op.userOperationHash === entry.baseOp && op.sender === entry.tank))
    await removePendingUserOperation(entry.id);
}
