import type { NetworkEntry } from "@/types";
import { cleanSavedRpcEndpoints } from "./customNetworkValidation";
import { getNetworkRpcEndpoints, moveNetworkRpcEndpoints } from "./rpcHistoryRepository";

export async function reconcileNetworkRpcEndpoints(args: {
  current: NetworkEntry;
  savedChainId: number;
  savedRpcUrl: string;
  requestedRpcEndpoints?: unknown;
}): Promise<void> {
  const { current, savedChainId, savedRpcUrl, requestedRpcEndpoints } = args;
  if (requestedRpcEndpoints !== undefined) {
    const cleanedRpcEndpoints = cleanSavedRpcEndpoints(
      requestedRpcEndpoints,
      savedRpcUrl,
    );
    await moveNetworkRpcEndpoints(
      current.chainId,
      savedChainId,
      savedRpcUrl,
      cleanedRpcEndpoints,
    );
    return;
  }

  if (savedRpcUrl === current.rpcUrl && savedChainId === current.chainId) return;
  const existingRpcEndpoints = await getNetworkRpcEndpoints(
    current.chainId,
    current.rpcUrl,
  );
  await moveNetworkRpcEndpoints(
    current.chainId,
    savedChainId,
    savedRpcUrl,
    [...existingRpcEndpoints, { url: current.rpcUrl }],
  );
}

export function builtInRpcUpdate(
  current: NetworkEntry,
  cleaned: NetworkEntry,
  input: unknown,
  rescueSubmission: unknown,
  swapSubmission?: unknown,
): NetworkEntry {
  // Ordinary Settings edits cannot opt in or transfer the drawer's consent
  // to a different RPC. Only keep it for the exact same endpoint.
  const swapUseRpc = swapSubmission === "rpc" ||
    (swapSubmission === undefined && current.swapUseRpc && current.rpcUrl === cleaned.rpcUrl);
  const useRpc = rescueSubmission === "rpc" ||
    (rescueSubmission === undefined && current.rescueUseRpc && current.rpcUrl === cleaned.rpcUrl);
  const preference = (input as NetworkEntry)?.rpcOnly;
  const rpcOnly = typeof preference === "boolean" ? preference : current.rpcOnly || current.rpcUrl !== cleaned.rpcUrl;
  return {
    chainId: current.chainId,
    ...(current.chainId === 1 && rpcOnly ? { rpcOnly: true } : {}),
    rpcUrl: cleaned.rpcUrl,
    ...(swapUseRpc ? { swapUseRpc: true } : {}),
    ...(useRpc ? { rescueUseRpc: true } : {}),
    explorer: Object.prototype.hasOwnProperty.call(input, "explorer") ? cleaned.explorer : current.explorer,
    hidden: current.hidden,
  };
}
