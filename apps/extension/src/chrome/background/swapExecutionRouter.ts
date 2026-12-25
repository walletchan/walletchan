import { attachSwapNote } from "../history/notes";
import { tankError } from "../gasTank/errors";
/** Trusted-UI transport for direct Bankr and local swap execution. */
export const BACKGROUND_SWAP_EXECUTION_MESSAGE_TYPES = [
  "gasTankFunding", "executeSwapWithGasTank",
  "executeSwapDirect", "executeSwapBatch", "executeSwapAtomicPK",
  "executeSwapWithFeeToken",
  "executeStakingDirect",
  "executeStakingBatch",
  "executeStakingAtomicPK",
] as const;
export type BackgroundSwapExecutionRouteResult =
  | { handled: false }
  | { handled: true; keepChannelOpen: boolean };
export type BackgroundSwapExecutionDependencies = {
  runInternalIrreversibleOperation: <T>(
    resolve: () => Promise<T>,
  ) => Promise<T>;
  handleExecuteSwapDirect: (...args: any[]) => Promise<any>;
  handleExecuteSwapBatch: (...args: any[]) => Promise<any>;
  handleExecuteSwapAtomicPK: (input: any) => Promise<any>;
  handleExecuteSwapWithFeeToken: (input: any) => Promise<any>;
};
const HANDLED_ASYNC: BackgroundSwapExecutionRouteResult = {
  handled: true,
  keepChannelOpen: true,
};

function executionError(error: unknown): { success: false; error: string } {
  return {
    success: false,
    error: error instanceof Error ? error.message : "Swap execution failed",
  };
}

export function createBackgroundSwapExecutionMessageRouter(
  dependencies: BackgroundSwapExecutionDependencies,
): (
  message: any,
  sendResponse: (response?: any) => void,
) => BackgroundSwapExecutionRouteResult {
  return (message, sendResponse) => {
    const accountLock = { accountId: message?.accountId, fromAddress: message?.fromAddress };
    const respond = async (result: any) => {
      if (message?.noteRequestId && message.type.startsWith("executeSwap")) {
        // Annotation failures must never turn an accepted submission into a retry.
        await attachSwapNote(message.noteRequestId, result?.txIds?.at(-1)).catch(() => {});
      }
      sendResponse(result);
    };
    switch (message?.type) {
      case "gasTankFunding": {
        const run = async () => (await import("../gasTank/funding")).handleFunding(message);
        const result = message.action === "quote" ? run() : dependencies.runInternalIrreversibleOperation(run);
        void result.then(sendResponse, error => sendResponse({ success: false,error:tankError(error,"Couldn’t complete this top up. Check Activity before retrying.") }));
        return HANDLED_ASYNC;
      }
      case "executeSwapWithGasTank":
        void dependencies.runInternalIrreversibleOperation(async () => {
          if (message.group?.kind !== "swap") throw Error("Invalid swap review");
          const {confirmGroup} = await import("../gasTank/groupReview");
          return confirmGroup(message.requestId,message.gasTankQuoteId,message.group,message.gasEstimates);
        }).then(respond, () => sendResponse({success:false,error:"Refresh the swap."}));
        return HANDLED_ASYNC;
      case "executeSwapDirect":
        dependencies
          .runInternalIrreversibleOperation(() =>
            dependencies.handleExecuteSwapDirect(
              message.transactions,
              message.chainName,
              message.gasEstimates,
              accountLock,
            ),
          )
          .then(respond, (error) => sendResponse(executionError(error)));
        return HANDLED_ASYNC;
      case "executeStakingDirect":
        dependencies
          .runInternalIrreversibleOperation(() =>
            dependencies.handleExecuteSwapDirect(
              message.transactions,
              message.chainName,
              message.gasEstimates,
              accountLock,
              { allowImpersonator: false },
            ),
          )
          .then(respond, (error) => sendResponse(executionError(error)));
        return HANDLED_ASYNC;
      case "executeSwapBatch":
      case "executeStakingBatch":
        dependencies
          .runInternalIrreversibleOperation(() =>
            dependencies.handleExecuteSwapBatch(
              message.batchTx,
              message.originalTransactions,
              message.chainId,
              message.chainName,
              accountLock,
            ),
          )
          .then(respond, (error) => sendResponse(executionError(error)));
        return HANDLED_ASYNC;
      case "executeSwapAtomicPK":
      case "executeStakingAtomicPK":
        dependencies
          .runInternalIrreversibleOperation(() =>
            dependencies.handleExecuteSwapAtomicPK({
              originalTransactions: message.originalTransactions,
              chainId: message.chainId,
              chainName: message.chainName,
              accountLock,
              gasOverrides: message.gasOverrides,
              reviewedDelegation: message.reviewedDelegation,
            }),
          )
          .then(respond, (error) => sendResponse(executionError(error)));
        return HANDLED_ASYNC;

      case "executeSwapWithFeeToken":
        dependencies
          .runInternalIrreversibleOperation(() =>
            dependencies.handleExecuteSwapWithFeeToken({
              requestId: message.requestId,
              quoteId: message.quoteId,
              originalTransactions: message.originalTransactions,
              chainId: message.chainId,
              chainName: message.chainName,
              accountLock,
            }),
          )
          .then(respond, (error) => sendResponse(executionError(error)));
        return HANDLED_ASYNC;

      default:
        return { handled: false };
    }
  };
}
