import { restoreResult } from "./restoreResult";
import { interruptSequence } from "./sequence";
import { getTxById, updateTxInHistory } from "../txHistoryStorage";
import { failOriginal } from "./groupExecution";
import { clearUnsent, checkpoint, type Observation } from "./refillJournal";
import { observeRefill } from "./refillSettlement";
import { refillKey } from "./refillKey";

// A new browser session can only settle history, never authorize a send.
export async function reconcileDetached(entry: Observation) {
  if (entry.step !== "broadcasting" && entry.reservation) {
    delete entry.reservation;
    await checkpoint(entry);
  }
  await clearUnsent(entry);
  await interruptSequence(entry);
  const row = await getTxById(entry.id);
  await restoreResult(entry,row);
  if (row?.status === "processing" && !row.txHash && row.gasTank?.tank === entry.tank) {
    const meta = {...row.gasTank, expired:true};
    const uncertain = entry.step === "broadcasting";
    if (!row.gasTank.expired) {
      await failOriginal(entry.id,"Transaction approval expired",entry);
      if (entry.step === "submitted") {
        await updateTxInHistory(entry.id,{gasTank:{...meta,stage:"delayed"}});
      }
    }
    const outcome = uncertain || meta.destinationTxHash ? "delivered" : entry.step === "prepared" ?
      "failed" : await observeRefill(entry,meta,row.chainId,row.tx.from);
    if (outcome === "waiting") {
      if (meta.sourceTxHash !== row.gasTank.sourceTxHash)
        await updateTxInHistory(entry.id,{gasTank:{...meta,stage:"delayed"}});
      return;
    }
    await updateTxInHistory(entry.id,{status:"failed",completedAt:Date.now(),broadcastUncertain:uncertain,
      error:uncertain ? "Broadcast unconfirmed. Check the network before retrying." :
        outcome === "delivered" ? "Transaction expired after refill" : "Refill not delivered",
      gasTank:{...meta,stage:uncertain ? "pending" : outcome === "delivered" ? "paused" : "failed"}});
  }
  await chrome.alarms.clear(refillKey(entry.tank));
  await checkpoint(entry,true);
}
