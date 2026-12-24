import { getBundleStatuses } from "../batch/bundleStatusStorage";
import { BUNDLE_STATUS, type BundleStatus } from "../erc5792Types";
import {
  getWalletConnectPendingRequests,
  removeWalletConnectPendingRequest,
  saveWalletConnectTerminalResponse,
  type WalletConnectPendingRequest,
} from "./storage";
import {
  replayWalletConnectTerminalResponse,
  type WalletKitLike,
} from "./protocol";

function submitted(bundle: BundleStatus) {
  return !!(bundle.txHash || bundle.txHashes?.length || bundle.receipts?.length);
}

function hasDecision(bundle: BundleStatus) {
  return !!bundle.walletConnect && (submitted(bundle) || bundle.status === BUNDLE_STATUS.OFFCHAIN_FAILURE);
}

// All execution paths, including split and cross-dapp batches, publish bundle
// status. A queued bundle or a change of execution plan is not an approval.
async function deliverBatchDecision(kit: WalletKitLike, route: WalletConnectPendingRequest, bundle: BundleStatus) {
  const source = bundle.walletConnect;
  if (route.kind !== "batch" || route.terminalResponse || route.method !== "wallet_sendCalls" ||
      source?.topic !== route.topic || source.requestId !== route.requestId || source.method !== route.method ||
      bundle.id !== route.id || !kit.getActiveSessions()[route.topic]) return;

  if (!hasDecision(bundle)) return;
  const message = bundle.error || "Batch submission failed";
  // Never invite a retry on an ambiguous failure or after a partial send.
  const rejected = message === "User rejected batch transaction" ||
    message === "Cross-dapp batch rejected by user" || message === "Removed from cross-dapp batch by user" ||
    message === "User rejected call 1 of split batch";
  const saved = await saveWalletConnectTerminalResponse(route.topic, route.requestId, submitted(bundle)
    ? { kind: "result", value: { id: bundle.id } }
    : { kind: "error", code: rejected ? 4001 : -32000, message: message.slice(0, 1000) });
  if (saved) await replayWalletConnectTerminalResponse(kit, saved);
}

export function watchBatchSubmissions(kit: WalletKitLike, current: () => boolean) {
  const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const bundles = changes.bundleStatuses?.newValue as BundleStatus[] | undefined;
    if (area !== "local" || !current() || !Array.isArray(bundles)) return;
    const previous = (changes.bundleStatuses.oldValue ?? []) as BundleStatus[];
    const decided = new Set(previous.filter(hasDecision).map(b => b.id));
    const remote = bundles.filter(b => hasDecision(b) && !decided.has(b.id));
    if (!remote.length) return;
    void getWalletConnectPendingRequests().then(routes => {
      if (!current()) return;
      return Promise.allSettled(remote.map(bundle => {
        const route = routes[bundle.id];
        if (route) return deliverBatchDecision(kit, route, bundle);
      }));
    }).catch(() => {}); // Reconciled on the next WalletKit initialization.
  };
  chrome.storage.onChanged.addListener(changed);
  return () => chrome.storage.onChanged.removeListener(changed);
}

/**
 * Replays terminal JSON-RPC responses that were durably stored before an
 * ambiguous relay failure. A route is cleared only after delivery succeeds or
 * WalletKit confirms the owning session no longer exists.
 */
export async function flushWalletConnectTerminalResponses(
  kit: WalletKitLike,
): Promise<void> {
  const routes = Object.values(await getWalletConnectPendingRequests());
  const activeSessions = kit.getActiveSessions() || {};
  const waiting = routes.filter(route => route.kind === "batch" && !route.terminalResponse);
  if (waiting.length) {
    const bundles = await getBundleStatuses();
    await Promise.allSettled(waiting.map(route => {
      const bundle = bundles.find(b => b.id === route.id);
      if (bundle) return deliverBatchDecision(kit, route, bundle);
    }));
  }
  await Promise.allSettled(
    routes
      .filter((route) => route.terminalResponse)
      .map(async (route) => {
        if (!activeSessions[route.topic]) {
          await removeWalletConnectPendingRequest(route.id);
          return;
        }
        await replayWalletConnectTerminalResponse(kit, route);
      }),
  );
}
