import type { PendingTxRequest } from "../requests/pendingTxStorage";
import { getPendingTxRequestById, savePendingTxRequest } from "../requests/pendingTxStorage";
import { validatePendingRequestAuthorization } from "../requests/pendingRequestLifecycle";
import { pinnedTxRequest } from "../requests/pinnedRequest";
import { discardUnbroadcastTx } from "../txHistoryStorage";
import type { LocalSigningAccount } from "./localExecution";

// The worker consumes the durable request before signing. Restore it only
// under the original resolution lease and only after a definite rejection.
export async function restoreRejectedReview(pending: PendingTxRequest, account: LocalSigningAccount) {
  const key = `txResult:${pending.id}`;
  try {
    if (!(await validatePendingRequestAuthorization("transaction", pending)).authorized ||
        (await chrome.storage.local.get(key))[key] ||
        !(await discardUnbroadcastTx(pending.id))) return false;
    const request = pinnedTxRequest(account, pending);
    try {
      await savePendingTxRequest(request);
    } catch {
      // Badge refresh can fail after the request has been saved.
      const stored = await getPendingTxRequestById(request.id);
      return JSON.stringify(stored) === JSON.stringify(request);
    }
    return true;
  } catch {
    return false;
  }
}

// Acknowledge accepted and uncertain sends before receipt processing.
// A rejection reaches the renderer only after cleanup and lease release.
export function awaitNativeBroadcast(
  run: (accepted?: () => void) => Promise<void | string>,
) {
  return new Promise<{ success: boolean; error?: string }>((resolve, reject) => {
    const accepted = () => resolve({ success: true });
    Promise.resolve(run(accepted)).then(error => error ? resolve({ success: false, error }) : accepted(), reject);
  });
}
