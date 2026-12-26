import {
  getPendingBatchTxRequestById,
  getPendingBatchTxRequests,
} from "./pendingBatchTxStorage";
import {
  getPendingErc7715PermissionRequestById,
  getPendingErc7715PermissionRequests,
} from "../pendingErc7715PermissionStorage";
import {
  getPendingSignatureRequestById,
  getPendingSignatureRequests,
} from "./pendingSignatureStorage";
import {
  getPendingTxRequestById,
  getPendingTxRequests,
} from "./pendingTxStorage";
import {
  type PendingRequestLifecycleContext,
  pendingRequestLifecycleErrors,
  pendingRequestMatchesInjectedOrigin,
} from "./pendingRequestLifecycle";
import { terminalizeUnauthorizedPendingRequest } from "./pendingRequestTerminalization";
import {
  normalizeDappOrigin,
} from "./dappPermissionStorage";
import { runErc7715PermissionResolution } from "../erc7715/resolution";
import { runPendingRequestResolution } from "./pendingRequestResolution";
import { cancelCrossDappBatchForDappOrigin } from "../crossDappBatch/lifecycle";
import { cancelMetadataPromptsForDappOrigin } from "./pendingMetadataPromptLifecycle";

const revokedFailure = {
  authorized: false as const,
  error: pendingRequestLifecycleErrors.authorizationRevoked,
  code: 4100,
};

/** Cancel every still-pending approval created by one injected exact origin. */
export async function cancelPendingRequestsForDappOrigin(
  rawOrigin: string,
  retainedIds: string[] = [],
): Promise<void> {
  const origin = normalizeDappOrigin(rawOrigin);
  if (!origin) return;
  const { cancelBunkerInboxRequests } = await import("../safeBunker/inbox");
  await cancelBunkerInboxRequests({ origin, retainedIds });

  const [transactions, signatures, batches, permissions] = await Promise.all([
    getPendingTxRequests(),
    getPendingSignatureRequests(),
    getPendingBatchTxRequests(),
    getPendingErc7715PermissionRequests(),
  ]);

  const cancelFamily = <T extends PendingRequestLifecycleContext>(
    family: "transaction" | "signature" | "batchTransaction",
    requests: T[],
    getCurrent: (id: string) => Promise<T | null>,
  ) => {
    return requests
      .filter((pending) =>
        !retainedIds.includes(pending.accountId ?? "") &&
        pendingRequestMatchesInjectedOrigin(pending, origin),
      )
      .map((pending) =>
        runPendingRequestResolution({
          family,
          requestId: pending.id,
          action: "expire",
          conflictResult: () => undefined,
          resolve: async () => {
            const current = await getCurrent(pending.id);
            if (!current || !pendingRequestMatchesInjectedOrigin(current, origin)) return;
            await terminalizeUnauthorizedPendingRequest(family, current, revokedFailure);
          },
        }),
      );
  };

  await Promise.all([
    ...cancelFamily("transaction", transactions, getPendingTxRequestById),
    ...cancelFamily("signature", signatures, getPendingSignatureRequestById),
    ...cancelFamily("batchTransaction", batches, getPendingBatchTxRequestById),
    ...permissions
      .filter((pending) =>
        !retainedIds.includes(pending.accountId ?? "") && pendingRequestMatchesInjectedOrigin(pending, origin),
      )
      .map((pending) =>
        runErc7715PermissionResolution(pending.id, async () => {
          const current = await getPendingErc7715PermissionRequestById(
            pending.id,
          );
          if (
            current &&
            pendingRequestMatchesInjectedOrigin(current, origin)
          ) {
            await terminalizeUnauthorizedPendingRequest(
              "erc7715Permission",
              current,
              revokedFailure,
            );
          }
          return {
            success: false,
            error: pendingRequestLifecycleErrors.authorizationRevoked,
          };
        }),
      ),
    cancelCrossDappBatchForDappOrigin(origin, retainedIds),
    retainedIds.length ? undefined : cancelMetadataPromptsForDappOrigin(origin),
  ]);
}
