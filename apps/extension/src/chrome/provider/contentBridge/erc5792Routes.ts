import { post, providerRequestId, providerOrigin } from "./transport";
import { waitForStorageResult } from "../../storageResultWaiter";
import { validateProviderChainBoundary } from "../chainBoundary";
import {
  getAttestedProviderChainId,
  pageFaviconUrl,
} from "./bridgeState";

function forwardQueryResult(
  id: unknown,
  key: string,
  type: "walletGetCapabilitiesResult" | "walletGetCallsStatusResult",
): void {
  waitForStorageResult<any>(key, 15_000)
    .then((result) => {
      if (result?.success === false) {
        post(type, {
          id,
          success: false,
          error: result.error,
        });
      } else {
        post(type, { id, success: true, result });
      }
    })
    .catch((error) =>
      post(type, {
        id,
        success: false,
        error: error.message,
      }),
    );
}

async function handleGetCapabilities(msg: any): Promise<void> {
  const { id, address, chainIds } = msg;
  const requestId = providerRequestId();
  forwardQueryResult(id, `capabilitiesResult:${requestId}`, "walletGetCapabilitiesResult");
  chrome.runtime.sendMessage({
    type: "walletGetCapabilities",
    requestId,
    address,
    chainIds,
  });
}

async function handleSendCalls(msg: any): Promise<void> {
  const { id, params } = msg;
  const boundary = validateProviderChainBoundary(
    params?.chainId,
    await getAttestedProviderChainId(),
  );
  if (!boundary.valid) {
    post("walletSendCallsResult", {
      id,
      success: false,
      error: boundary.error,
      code: 4901,
    });
    return;
  }
  const bundleId = providerRequestId();
  waitForStorageResult<{
    success: boolean;
    id?: string;
    error?: string;
    code?: number;
  }>(
    `batchTxAck:${bundleId}`,
    null,
  )
    .then((result) => {
      if (result.success) {
        post("walletSendCallsResult", {
          id,
          success: true,
          result: { id: result.id },
        });
      } else {
        post("walletSendCallsResult", {
          id,
          success: false,
          error: result.error,
          code: result.code,
        });
      }
    })
    .catch((error) =>
      post("walletSendCallsResult", {
        id,
        success: false,
        error: error.message,
      }),
    );
  chrome.runtime.sendMessage({
    type: "walletSendCalls",
    bundleId,
    params: { ...params, chainId: `0x${boundary.chainId.toString(16)}` },
    providerChainId: boundary.chainId,
    origin: providerOrigin(),
    favicon: pageFaviconUrl(),
  });
}

async function handleGetCallsStatus(msg: any): Promise<void> {
  const { id, bundleId } = msg;
  const requestId = providerRequestId();
  forwardQueryResult(id, `callsStatusResult:${requestId}`, "walletGetCallsStatusResult");
  chrome.runtime.sendMessage({
    type: "walletGetCallsStatus",
    requestId,
    bundleId,
  });
}

export async function handleErc5792PageMessage(
  type: string,
  msg: any,
): Promise<boolean> {
  switch (type) {
    case "i_walletGetCapabilities":
      await handleGetCapabilities(msg);
      return true;
    case "i_walletSendCalls":
      await handleSendCalls(msg);
      return true;
    case "i_walletGetCallsStatus":
      await handleGetCallsStatus(msg);
      return true;
    case "i_walletShowCallsStatus":
      chrome.runtime.sendMessage({
        type: "walletShowCallsStatus",
        bundleId: msg.bundleId,
      });
      return true;
    default:
      return false;
  }
}
