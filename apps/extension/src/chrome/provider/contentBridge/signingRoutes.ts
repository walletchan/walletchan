import { providerTransaction, post, providerRequestId, providerOrigin } from "./transport";
import type { NetworksInfo } from "@/types";
import { waitForStorageResult } from "../../storageResultWaiter";
import { validateProviderChainBoundary } from "../chainBoundary";
import {
  bridgeState,
  getAttestedProviderChainId,
  pageFaviconUrl,
} from "./bridgeState";

function forwardResult(
  id: unknown,
  key: string,
  type: "sendTransactionResult" | "signatureRequestResult" | "watchAssetResult",
): void {
  waitForStorageResult<{
    success: boolean;
    txHash?: string;
    signature?: string;
    error?: string;
    code?: number;
  }>(key, null)
    .then((result) =>
      post(type, {
        id,
        success: result.success,
        ...(type === "sendTransactionResult" ? { txHash: result.txHash } : {}),
        ...(type === "signatureRequestResult" ? { signature: result.signature } : {}),
        error: result.error,
        code: result.code,
      }),
    )
    .catch((error) => post(type, { id, success: false, error: error.message }));
}

async function chainPin(
  chainId: unknown,
): Promise<ReturnType<typeof validateProviderChainBoundary>> {
  return validateProviderChainBoundary(
    chainId,
    await getAttestedProviderChainId(),
  );
}

async function handleSendTransaction(msg: any): Promise<void> {
  const { id, chainId } = msg;
  const tx = providerTransaction(msg);
  const boundary = await chainPin(chainId);
  if (!boundary.valid) {
    post("sendTransactionResult", {
      id,
      success: false,
      error: boundary.error,
      code: 4901,
    });
    return;
  }
  const txId = providerRequestId();
  forwardResult(id, `txResult:${txId}`, "sendTransactionResult");
  chrome.runtime.sendMessage({
    type: "sendTransaction",
    txId,
    tx: { ...tx, chainId: boundary.chainId },
    providerChainId: boundary.chainId,
    origin: providerOrigin(),
    favicon: pageFaviconUrl(),
  });
}

async function handleSignature(msg: any): Promise<void> {
  const { id, method, params, chainId } = msg;
  const boundary = await chainPin(chainId);
  if (!boundary.valid) {
    post("signatureRequestResult", {
      id,
      success: false,
      error: boundary.error,
      code: 4901,
    });
    return;
  }
  const sigId = providerRequestId();
  forwardResult(id, `sigResult:${sigId}`, "signatureRequestResult");
  chrome.runtime.sendMessage({
    type: "signatureRequest",
    sigId,
    signature: { method, params, chainId: boundary.chainId },
    providerChainId: boundary.chainId,
    origin: providerOrigin(),
    favicon: pageFaviconUrl(),
  });
}

async function handleWatchAsset(msg: any): Promise<void> {
  const { id, asset, chainId } = msg;
  const boundary = await chainPin(chainId);
  if (!boundary.valid) {
    post("watchAssetResult", {
      id,
      success: false,
      error: boundary.error,
      code: 4901,
    });
    return;
  }
  const watchAssetId = providerRequestId();
  forwardResult(id, `watchAssetResult:${watchAssetId}`, "watchAssetResult");
  chrome.runtime.sendMessage({
    type: "watchAsset",
    watchAssetId,
    asset,
    chainId: boundary.chainId,
    providerChainId: boundary.chainId,
    origin: providerOrigin(),
    favicon: pageFaviconUrl(),
  });
}

async function handleRpcRequest(msg: any): Promise<void> {
  const { id, method, params } = msg;
  const { networksInfo } = (await chrome.storage.sync.get(
    "networksInfo",
  )) as { networksInfo?: NetworksInfo };
  const rpcUrl =
    networksInfo && bridgeState.chainName
      ? networksInfo[bridgeState.chainName]?.rpcUrl
      : undefined;
  if (!rpcUrl) {
    post("rpcResponse", {
      id,
      result: undefined,
      error: "No RPC URL configured for current chain",
    });
    return;
  }
  const rpcId = providerRequestId();
  waitForStorageResult<{ result?: unknown; error?: string }>(
    `rpcResult:${rpcId}`,
    30_000,
  )
    .then((response) =>
      post("rpcResponse", {
        id,
        result: response.result,
        error: response.error,
      }),
    )
    .catch((error) =>
      post("rpcResponse", { id, result: undefined, error: error.message }),
    );
  chrome.runtime.sendMessage({ type: "rpcRequest", rpcId, rpcUrl, method, params });
}

export async function handleSigningPageMessage(
  type: string,
  msg: any,
): Promise<boolean> {
  switch (type) {
    case "i_sendTransaction":
      await handleSendTransaction(msg);
      return true;
    case "i_signatureRequest":
      await handleSignature(msg);
      return true;
    case "i_watchAsset":
      await handleWatchAsset(msg);
      return true;
    case "i_rpcRequest":
      await handleRpcRequest(msg);
      return true;
    default:
      return false;
  }
}
