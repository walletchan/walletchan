import { getBundleStatus, getBundleStatuses, updateBundleStatus } from "../batch/bundleStatusStorage";
import { BUNDLE_STATUS } from "../erc5792Types";
import { getPendingBatchTxRequestById } from "../requests/pendingBatchTxStorage";
import { getPendingSignatureRequestById } from "../requests/pendingSignatureStorage";
import { getPendingTxRequestById } from "../requests/pendingTxStorage";
import { writeResultToStorage } from "../transactions/runtime";
import { getTxById, updateTxInHistory } from "../txHistoryStorage";
import { finishFlight, interruptedFlights, type Flight } from "./flights";
import { trackRemoteBundle } from "./tracking";

const interrupted = "Wallet response interrupted. Check your connected wallet before trying again.";

async function recover({ kind, id, accountId }: Flight) {
  const key = kind + "Result:" + id;
  if ((await chrome.storage.local.get(key))[key]) return;
  // A surviving review has not crossed the consume-before-dispatch boundary.
  if (kind === "sig") {
    if (await getPendingSignatureRequestById(id)) return;
    await writeResultToStorage(key, { success: false, error: "Signing interrupted. Request a new signature." });
    return;
  }
  if (kind === "tx") {
    if (await getPendingTxRequestById(id)) return;
    const tx = await getTxById(id);
    if (tx && (tx.accountId !== accountId || tx.accountType !== "walletConnect")) return;
    if (tx?.txHash) {
      await writeResultToStorage(key, { success: true, txHash: tx.txHash });
      return;
    }
    if (tx?.status === "processing") {
      await updateTxInHistory(id, { status: "failed", broadcastUncertain: true, error: interrupted, completedAt: Date.now() });
    }
  } else {
    if (await getPendingBatchTxRequestById(id)) return;
    const bundle = await getBundleStatus(id);
    if (!bundle) return;
    if (bundle.status === BUNDLE_STATUS.PENDING && bundle.remoteSequence && bundle.txHashes?.length) {
      await updateBundleStatus(id, { remoteSequence: { ...bundle.remoteSequence, tracking: true } });
    }
    // Older records may lack the reviewed count. A hash alone proves neither
    // a revert nor that all the requested calls succeeded.
    if (bundle.remote || bundle.txHash || bundle.txHashes?.length || bundle.status === BUNDLE_STATUS.CONFIRMED) {
      await writeResultToStorage(key, { success: true, txHash: bundle.txHash ?? bundle.txHashes?.at(-1) });
      return;
    }
    if (bundle.status === BUNDLE_STATUS.PENDING) {
      await updateBundleStatus(id, {
        status: BUNDLE_STATUS.OFFCHAIN_FAILURE,
        error: interrupted, completedAt: Date.now(),
      });
    }
  }
  await writeResultToStorage(key, { success: false, error: interrupted });
}

export async function resumeSignerRequests() {
  for (const flight of await interruptedFlights()) {
    await recover(flight).then(() => finishFlight(flight.kind, flight.id, flight.worker)).catch(() => {});
  }
  for (const bundle of await getBundleStatuses()) {
    if ((bundle.remote || bundle.remoteSequence?.tracking) && bundle.status === BUNDLE_STATUS.PENDING) void trackRemoteBundle(bundle.id);
  }
}
