/** Trusted wallet-UI preference mutation; never callable from a provider. */
import { ACCOUNTS_LOCK_KEY, getAccounts, saveAccounts } from "../accounts/repository";
import { withStorageLock, WALLET_SECRET_OPERATION_LOCK_KEY } from "../storageLock";
import { gridPlusSigningEpoch } from "./repository";
import { isCurrentAuthCeremonyEpoch } from "../authTransition";
import { beginGridPlus7702PreferenceChange } from "./executionPolicy";
import { getPendingBatchTxRequestById } from "../requests/pendingBatchTxStorage";
import { runPendingRequestResolution } from "../requests/pendingRequestResolution";
import { handleRejectBatchTransaction } from "../batch/batchRequestStatusHandlers";

type Result = { success: boolean; error?: string };
export async function setGridPlus7702Preference(input: Record<string, unknown>): Promise<Result> {
  if (typeof input.accountId !== "string" || typeof input.enabled !== "boolean" ||
      (input.bundleId !== undefined && (typeof input.bundleId !== "string" || input.enabled))) {
    return { success: false, error: "Invalid Gridplus EIP-7702 setting." };
  }
  const { accountId, enabled, bundleId } = input;
  const epoch = gridPlusSigningEpoch();
  const mutate = async (): Promise<Result> => {
    try {
      return await withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, () => withStorageLock(ACCOUNTS_LOCK_KEY, async () => {
        if (bundleId !== undefined) {
          const pending = await getPendingBatchTxRequestById(bundleId as string);
          if (!pending || pending.accountId !== accountId || pending.accountType !== "gridplus") {
            return { success: false, error: "Gridplus batch request is no longer available." };
          }
        }
        const accounts = await getAccounts();
        const account = accounts.find((row) => row.id === accountId);
        if (!account || account.type !== "gridplus") return { success: false, error: "Gridplus account not found." };
        // Re-check a live session after storage awaits; no stale renderer may write after lock/reset.
        if (!isCurrentAuthCeremonyEpoch(epoch) || gridPlusSigningEpoch() !== epoch) {
          return { success: false, error: "Wallet session changed. Unlock and try again." };
        }
        const finishChange = beginGridPlus7702PreferenceChange(accountId);
        account.eip7702Disabled = !enabled;
        try { await saveAccounts(accounts); } finally { finishChange(); }
        void chrome.runtime.sendMessage({ type: "accountsUpdated" }).catch(() => undefined);
        return bundleId === undefined ? { success: true } : handleRejectBatchTransaction(bundleId as string);
      }));
    } catch {
      return { success: false, error: "Could not update the Gridplus EIP-7702 setting. Try again." };
    }
  };
  if (bundleId === undefined) return mutate();
  return runPendingRequestResolution({ family: "batchTransaction", requestId: bundleId as string, action: "reject",
    resolve: mutate, conflictResult: () => ({ success: false, error: "This batch request is already being handled." }) });
}
