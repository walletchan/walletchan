import { providerRequestId, providerOrigin } from "./transport";
import { waitForStorageResult } from "../../storageResultWaiter";
import { validateProviderChainBoundary } from "../chainBoundary";
import {
  getAttestedProviderChainId,
  pageFaviconUrl,
} from "./bridgeState";

const RESULT_PREFIX = "erc7715PermissionResult:";

function post(msg: Record<string, unknown>): void {
  window.postMessage({ type: "walletExecutionPermissionsResult", msg }, "*");
}

export async function handleExecutionPermissionPageMessage(
  type: string,
  msg: any,
): Promise<boolean> {
  if (type !== "i_walletExecutionPermissions") return false;
  const { id, method, params, chainId } = msg;
  const boundary = validateProviderChainBoundary(
    chainId,
    await getAttestedProviderChainId(),
  );
  if (!boundary.valid) {
    post({ id, success: false, error: boundary.error, code: 4901 });
    return true;
  }

  try {
    const needsApproval = method === "wallet_requestExecutionPermissions";
    const requestId = needsApproval ? providerRequestId() : undefined;
    const response = await chrome.runtime.sendMessage({
      type: "walletExecutionPermissions",
      ...(needsApproval ? { requestId } : {}),
      method,
      params,
      chainId: boundary.chainId,
      providerChainId: boundary.chainId,
      origin: providerOrigin(),
      favicon: pageFaviconUrl(),
    });
    let result = response;
    if (needsApproval) {
      if (response?.success !== true) {
        post({
          id,
          success: false,
          error: response?.error || `${method} failed`,
        });
        return true;
      }
      result = await waitForStorageResult<{
        success: boolean;
        result?: unknown;
        error?: string;
      }>(
        `${RESULT_PREFIX}${requestId}`,
        null,
      );
    }
    post({
      id,
      success: result?.success === true,
      result: result?.result,
      error: result?.success === true ? undefined : result?.error || `${method} failed`,
    });
  } catch (error) {
    post({
      id,
      success: false,
      error: error instanceof Error ? error.message : `${method} failed`,
    });
  }
  return true;
}
