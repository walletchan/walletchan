import { getStoredRpcUrl } from "@/lib/chains";
import { getAccountById } from "../accounts/repository";
import { getBundleStatus, updateBundleStatus } from "../batch/bundleStatusStorage";
import { callFingerprint } from "./payload";
import { BUNDLE_STATUS, type BundleStatus } from "../erc5792Types";
import { fetchReceipt, fetchTxByHash } from "../forceInclusion/receiptRpc";
import { toBundleReceipt } from "../history/receiptTransport";
import { addTxToHistory } from "../txHistoryStorage";
import { signerFor } from "./pairing";
import { remoteStatus } from "./batchPolicy";

const polling = new Map<string, symbol>();

// The sending worker has stopped. Reconcile the last hash only, even when
// there were more calls in the review. Never resume execution here.
async function reconcileSequence(bundle: BundleStatus) {
  const sequence = bundle.remoteSequence;
  const hashes = bundle.txHashes ?? [];
  const hash = hashes.at(-1);
  const receipts = [...(bundle.receipts ?? [])];
  if (!sequence?.tracking || !hash || hash !== bundle.txHash || hashes.length > sequence.count ||
      ![hashes.length - 1, hashes.length].includes(receipts.length) ||
      receipts.some((r, i) => r.transactionHash.toLowerCase() !== hashes[i].toLowerCase())) return false;
  if (receipts.length < hashes.length) {
    const rpc = await getStoredRpcUrl(bundle.chainId);
    if (!rpc) return false;
    const receipt = await fetchReceipt(rpc, hash);
    if (receipt?.transactionHash?.toLowerCase() !== hash.toLowerCase() ||
        !["0x1", "0x0"].includes(receipt.status)) return true;
    const tx = await fetchTxByHash(rpc, hash);
    if (!tx) return true;
    if (tx.hash?.toLowerCase() !== hash.toLowerCase() ||
        callFingerprint(tx.from, tx.to, tx.value, tx.input) !== sequence.fingerprint) return false;
    receipts.push(toBundleReceipt(receipt));
  }
  const successes = receipts.filter(r => r.status === "0x1").length;
  const status = successes === sequence.count ? BUNDLE_STATUS.CONFIRMED :
    successes ? BUNDLE_STATUS.PARTIAL_REVERT : BUNDLE_STATUS.REVERTED;
  await updateBundleStatus(bundle.id, {
    receipts, status, completedAt: Date.now(), remoteSequence: undefined,
    error: status === BUNDLE_STATUS.CONFIRMED ? undefined :
      status === BUNDLE_STATUS.REVERTED ? "Transaction reverted." : "Batch stopped before all calls succeeded.",
  });
  return false;
}

/** Only the private outbound ID is sent to the phone. Source receipts from the configured chain. */
async function refresh(id: string) {
  const bundle = await getBundleStatus(id);
  if (bundle?.status !== BUNDLE_STATUS.PENDING) return false;
  if (bundle.remoteSequence?.tracking) return reconcileSequence(bundle);
  if (!bundle.remote) return false;
  const { remote, chainId } = bundle;
  const account = await getAccountById(remote.accountId);
  if (account?.type !== "walletConnect" || account.sessionBinding !== remote.binding) return false;
  const query = await signerFor(account, chainId, "wallet_getCallsStatus");
  const result = remoteStatus(await query([remote.id]), remote.id, chainId, bundle.atomic, remote.count);
  if (result.status === BUNDLE_STATUS.PENDING) return true;
  const rpcUrl = await getStoredRpcUrl(chainId);
  if (!rpcUrl) return false;
  const receipts = [];
  for (const hash of result.hashes) {
    const raw = await fetchReceipt(rpcUrl, hash);
    if (raw?.transactionHash?.toLowerCase() !== hash.toLowerCase() ||
        !["0x1", "0x0"].includes(raw.status)) return true;
    receipts.push(toBundleReceipt(raw));
  }
  if (result.status === BUNDLE_STATUS.CONFIRMED && receipts.some(r => r.status !== "0x1")) return true;
  const live = await getBundleStatus(id);
  if (live?.remote?.id !== remote.id || live.remote.binding !== remote.binding || live.status !== BUNDLE_STATUS.PENDING) return false;
  for (const receipt of receipts) {
    const tx = await fetchTxByHash(rpcUrl, receipt.transactionHash);
    if (tx?.hash?.toLowerCase() !== receipt.transactionHash.toLowerCase()) return true;
    // Bundlers can be the outer sender. Do not misattribute their transaction to the EOA.
    if (tx.from?.toLowerCase() !== account.address.toLowerCase()) continue;
    await addTxToHistory({
      id: id + ":" + receipt.transactionHash, accountType: account.type, accountId: account.id,
      tx: { chainId, from: account.address, to: tx.to, data: tx.input, value: tx.value },
      txHash: receipt.transactionHash, status: receipt.status === "0x1" ? "success" : "failed",
      chainId, chainName: "Chain " + chainId, origin: bundle.origin ?? "WalletConnect", favicon: null,
      createdAt: bundle.createdAt, completedAt: Date.now(), functionName: "WalletConnect batch",
    }, id);
  }
  await updateBundleStatus(id, {
    status: result.status, atomic: result.atomic, receipts, txHashes: result.hashes,
    txHash: result.hashes.at(-1), completedAt: Date.now(), remote: undefined,
  }, row => row.status === BUNDLE_STATUS.PENDING && row.remote?.binding === remote.binding && row.remote.id === remote.id);
  return false;
}

export async function trackRemoteBundle(id: string, reconnected = false) {
  if (!reconnected && polling.has(id)) return;
  const generation = Symbol();
  polling.set(id, generation);
  try {
    for (let i = 0; i < 12 && polling.get(id) === generation && await refresh(id); i++) {
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  } catch {
    // Locked, offline or no longer paired. A later authorized status query can resume reads.
  } finally {
    if (polling.get(id) === generation) polling.delete(id);
  }
}
