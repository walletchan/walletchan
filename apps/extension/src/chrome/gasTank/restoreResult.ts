import { isHash } from "viem";
import { getBundleStatus } from "../batch/bundleStatusStorage";
import { createCrossDappBatchFanOutFromRoute, trackCrossDappBatchCompletion } from "../crossDappBatch/completion";
import { parseCrossDappBatchResultRoute } from "../crossDappBatch/resultRoute";
import { BUNDLE_STATUS } from "../erc5792Types";
import { startReceiptPolling } from "../forceInclusion/receiptPoller";
import type { CompletedTransaction } from "../history/types";
import { writeResultToStorage } from "../transactions/runtime";
import type { Observation } from "./refillJournal";

// The saved hash is the commit point. Repair delivery only, never dispatch.
export async function restoreResult(entry: Observation, row?: CompletedTransaction | null) {
  const txHash = row?.txHash;
  if (entry.step !== "broadcasting" || !row || row.gasTank?.tank !== entry.tank ||
      !txHash || !isHash(txHash) || entry.sequenceLength || entry.internal) return;
  const route = entry.route ? parseCrossDappBatchResultRoute(entry.route) : {
    transactionIds: entry.batch ? [] : [entry.id], bundleIds: entry.batch ? [entry.id] : [],
  };
  if (!route) throw Error("Invalid result route");
  const result = entry.route && row.status === "failed"
    ? {success:false,error:row.error ?? "Transaction reverted"} : {success:true,txHash};
  const keys = route.transactionIds.map(id => "txResult:" + id);
  if (entry.batch) keys.push("batchTxResult:" + entry.id);
  for (const key of keys) {
    const saved = (await chrome.storage.local.get(key))[key];
    if (!saved) await writeResultToStorage(key,result);
    else if (saved.result?.txHash === txHash) {
      const {completeWalletConnectRequestIfNeeded} = await import("../walletConnect/resultBridge");
      await completeWalletConnectRequestIfNeeded(key,result);
    }
  }
  const bundleIds: string[] = [];
  for (const id of route.bundleIds) {
    const bundle = await getBundleStatus(id);
    if (bundle?.status === BUNDLE_STATUS.PENDING && (!bundle.txHash || bundle.txHash === txHash))
      bundleIds.push(id);
  }
  if (!bundleIds.length) return;
  const {walletSendCalls} = createCrossDappBatchFanOutFromRoute({bundleIds,transactionIds:[]});
  if (row.status === "success") await walletSendCalls({kind:"confirmed",txHash});
  else if (row.status === "failed") await walletSendCalls({kind:"reverted",txHash,error:row.error ?? "Transaction reverted"});
  else {
    await walletSendCalls({kind:"submitted",txHash});
    startReceiptPolling(row.id,txHash,row.chainId);
    void trackCrossDappBatchCompletion({historyId:row.id,txHash,chainId:row.chainId,fanOutWalletSendCalls:walletSendCalls});
  }
}
