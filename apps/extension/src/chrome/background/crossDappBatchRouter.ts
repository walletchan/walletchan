/** Trusted-UI assembly and decision transport for the active cross-dapp batch. */
import { errorMessage } from "./routerResponses";
import { crossDappFeePaymentArgs } from "./crossDappBatchRouterSupport";
export const BACKGROUND_CROSS_DAPP_BATCH_MESSAGE_TYPES = [
  "addToCrossDappBatch",
  "addApprovalRevokeToTransactionBatch",
  "addCallsToCrossDappBatch",
  "appendApprovalRevokeToCrossDappBatch",
  "removeFromCrossDappBatch",
  "updateCallInCrossDappBatch",
  "rejectCrossDappBatch",
  "confirmCrossDappBatch",
] as const;
export type BackgroundCrossDappBatchRouteResult =
  | { handled: false }
  | { handled: true; keepChannelOpen: true };
export type BackgroundCrossDappBatchDependencies = {
  runPendingRequestResolution: <T>(options: any) => Promise<T>;
  runPendingRequestResolutions: <T>(options: any) => Promise<T>;
  pendingResolutionConflict: (action: any) => any;
  handleAddToCrossDappBatch: (txId: string) => Promise<any>;
  handleAddApprovalRevokesToTransactionBatch: (...args: any[]) => Promise<any>;
  handleAddCallsToCrossDappBatch: (bundleId: string) => Promise<any>;
  handleAppendApprovalRevokesToCrossDappBatch: (...args: any[]) => Promise<any>;
  resolveApprovalCleanupEvidence: (...args: any[]) => Promise<any>;
  handleRemoveFromCrossDappBatch: (txId: string) => Promise<any>;
  handleUpdateCallInCrossDappBatch: (...args: any[]) => Promise<any>;
  handleRejectCrossDappBatch: () => Promise<any>;
  handleConfirmCrossDappBatch: (...args: any[]) => Promise<any>;
};

const HANDLED_ASYNC: BackgroundCrossDappBatchRouteResult = {
  handled: true,
  keepChannelOpen: true,
};
function moveToActiveBatch(
  options: {
    family: "transaction" | "batchTransaction";
    requestId: string;
    resolve: () => Promise<any>;
    fallback: string;
  },
  dependencies: BackgroundCrossDappBatchDependencies,
  sendResponse: (response?: any) => void,
): void {
  dependencies
    .runPendingRequestResolutions({
      requests: [
        { family: options.family, requestId: options.requestId, action: "move" },
        { family: "crossDappBatch", requestId: "active", action: "move" },
      ],
      resolve: options.resolve,
      conflictResult: (_family: unknown, _requestId: unknown, action: unknown) =>
        dependencies.pendingResolutionConflict(action),
    })
    .then(sendResponse)
    .catch((error) =>
      sendResponse({
        success: false,
        error: errorMessage(error, options.fallback),
      }),
    );
}

function resolveActiveBatch(
  options: {
    action: "edit" | "reject" | "confirm";
    resolve: () => Promise<any>;
    fallback: string;
  },
  dependencies: BackgroundCrossDappBatchDependencies,
  sendResponse: (response?: any) => void,
): void {
  dependencies
    .runPendingRequestResolution({
      family: "crossDappBatch",
      requestId: "active",
      action: options.action,
      resolve: options.resolve,
      conflictResult: dependencies.pendingResolutionConflict,
    })
    .then(sendResponse)
    .catch((error) =>
      sendResponse({
        success: false,
        error: errorMessage(error, options.fallback),
      }),
    );
}

export function createBackgroundCrossDappBatchMessageRouter(
  dependencies: BackgroundCrossDappBatchDependencies,
): (
  message: any,
  sendResponse: (response?: any) => void,
) => BackgroundCrossDappBatchRouteResult {
  return (message, sendResponse) => {
    switch (message?.type) {
      case "addToCrossDappBatch": {
        const txId = typeof message.txId === "string" ? message.txId : "";
        moveToActiveBatch(
          {
            family: "transaction",
            requestId: txId,
            resolve: () => dependencies.handleAddToCrossDappBatch(txId),
            fallback: "Failed to add transaction to batch",
          },
          dependencies,
          sendResponse,
        );
        return HANDLED_ASYNC;
      }
      case "addApprovalRevokeToTransactionBatch": {
        const txId = typeof message.txId === "string" ? message.txId : "";
        moveToActiveBatch(
          {
            family: "transaction",
            requestId: txId,
            resolve: async () => {
              const targets = await dependencies.resolveApprovalCleanupEvidence({
                ref: { family: "transaction", requestId: txId },
                detectionId: message.detectionId,
                evidenceIds: message.evidenceIds,
              });
              return dependencies.handleAddApprovalRevokesToTransactionBatch(
                txId,
                targets,
              );
            },
            fallback: "Failed to add approval cleanup",
          },
          dependencies,
          sendResponse,
        );
        return HANDLED_ASYNC;
      }
      case "addCallsToCrossDappBatch": {
        const bundleId =
          typeof message.bundleId === "string" ? message.bundleId : "";
        moveToActiveBatch(
          {
            family: "batchTransaction",
            requestId: bundleId,
            resolve: () =>
              dependencies.handleAddCallsToCrossDappBatch(bundleId),
            fallback: "Failed to add calls to batch",
          },
          dependencies,
          sendResponse,
        );
        return HANDLED_ASYNC;
      }
      case "removeFromCrossDappBatch":
        resolveActiveBatch(
          {
            action: "edit",
            resolve: () =>
              dependencies.handleRemoveFromCrossDappBatch(message.txId),
            fallback: "Failed to remove transaction from batch",
          },
          dependencies,
          sendResponse,
        );
        return HANDLED_ASYNC;
      case "updateCallInCrossDappBatch":
        resolveActiveBatch(
          {
            action: "edit",
            resolve: () =>
              dependencies.handleUpdateCallInCrossDappBatch(
                message.txId,
                message.newData,
              ),
            fallback: "Failed to update batch",
          },
          dependencies,
          sendResponse,
        );
        return HANDLED_ASYNC;
      case "appendApprovalRevokeToCrossDappBatch":
        resolveActiveBatch(
          {
            action: "edit",
            resolve: async () => {
              const targets = await dependencies.resolveApprovalCleanupEvidence({
                ref: { family: "crossDappBatch", requestId: "active" },
                detectionId: message.detectionId,
                evidenceIds: message.evidenceIds,
              });
              return dependencies.handleAppendApprovalRevokesToCrossDappBatch(
                targets,
              );
            },
            fallback: "Failed to add approval cleanup",
          },
          dependencies,
          sendResponse,
        );
        return HANDLED_ASYNC;
      case "rejectCrossDappBatch":
        resolveActiveBatch(
          {
            action: "reject",
            resolve: dependencies.handleRejectCrossDappBatch,
            fallback: "Failed to reject cross-dapp batch",
          },
          dependencies,
          sendResponse,
        );
        return HANDLED_ASYNC;
      case "confirmCrossDappBatch":
        resolveActiveBatch(
          {
            action: "confirm",
            resolve: () =>
              dependencies.handleConfirmCrossDappBatch(
                message.password,
                message.gasEstimates,
                ...crossDappFeePaymentArgs(message),
                ...(message.tankPayment !== undefined ? [message.tankPayment] : []),
              ),
            fallback: "Failed to confirm cross-dapp batch",
          },
          dependencies,
          sendResponse,
        );
        return HANDLED_ASYNC;
      default:
        return { handled: false };
    }
  };
}
