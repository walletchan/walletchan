import { providerRequestId, providerOrigin } from "./transport";
import type { NetworksInfo } from "@/types";
import { getResolvedChainById } from "@/lib/chains";
import { parseProviderChainId } from "../chainBoundary";
import { waitForStorageResult } from "../../storageResultWaiter";
import {
  bridgeState,
  notifyDappChainSwitch,
  pageFaviconUrl,
  getPermissionRevision,
  setProviderChain,
} from "./bridgeState";

function post(type: string, msg: Record<string, unknown>): void {
  window.postMessage({ type, msg }, "*");
}

async function handleDappAccounts(msg: any): Promise<void> {
  const { id, method } = msg as {
    id: string;
    method: "eth_accounts" | "eth_requestAccounts";
  };
  if (method !== "eth_accounts" && method !== "eth_requestAccounts") return;
  const revision = getPermissionRevision();
  try {
    if (method === "eth_requestAccounts") {
      const requestId = providerRequestId();
      const pending = waitForStorageResult<{ success: boolean; error?: string; code?: number }>(
        `dappConnectionResult:${requestId}`, null,
      );
      chrome.runtime.sendMessage({
        type: "requestDappConnection", requestId,
        title: document.title?.trim().slice(0, 120) || undefined,
        favicon: pageFaviconUrl(), chainId: bridgeState.chainId,
      });
      const result = await pending;
      if (!result.success) {
        post("dappAccountsResult", { id, success: false, error: result.error, code: result.code });
        return;
      }
    }
    // Re-read after approval: the durable request result may predate a grant edit.
    const result = await chrome.runtime.sendMessage({ type: "getDappAccounts", chainId: bridgeState.chainId });
    if (revision !== getPermissionRevision()) {
      post("dappAccountsResult", { id, success: true, accounts: [] });
      return;
    }
    const accounts = result?.success && Array.isArray(result.accounts) ? result.accounts : [];
    bridgeState.dappConnected = accounts.length > 0;
    bridgeState.siteAccounts = accounts;
    bridgeState.siteTypes = result?.accountTypes;
    post("dappAccountsResult", {
      id, success: result?.success === true, accounts, error: result?.error, code: result?.code,
    });
  } catch (error) {
    post("dappAccountsResult", {
      id, success: false, error: error instanceof Error ? error.message : "Account request failed",
    });
  }
}

async function hasConnectedAccount(): Promise<boolean> {
  const permission = await chrome.runtime
    .sendMessage({ type: "getDappAccounts", chainId: bridgeState.chainId })
    .catch(() => null);
  return Array.isArray(permission?.accounts) && permission.accounts.length > 0;
}

let switchPending = false;

async function handleSwitchChain(msg: any): Promise<void> {
  const chainId = parseProviderChainId(msg?.chainId);
  const fail = (error: string, code: number) => post("switchEthereumChainError", {
    id: msg?.id, chainId: msg?.chainId, error, code,
  });
  if (!chainId) { fail("Invalid chainId", -32602); return; }
  if (switchPending) { fail("A network switch is already pending", -32002); return; }
  switchPending = true;
  const revision = getPermissionRevision();
  try {
    const readChain = async () => {
      const { networksInfo } = await chrome.storage.sync.get("networksInfo") as { networksInfo?: NetworksInfo };
      return getResolvedChainById(chainId, networksInfo);
    };
    let resolved = await readChain();
    if (!resolved?.rpcUrl || resolved.hidden) {
      fail(`Chain ${chainId} is not supported`, 4902); return;
    }
    const permission = await chrome.runtime.sendMessage({ type: "getDappAccounts" });
    if (permission?.success !== true) { fail("Unable to verify site permission", 4100); return; }
    if (!permission.accounts?.length) {
      const requestId = providerRequestId();
      await chrome.runtime.sendMessage({
        type: "requestDappConnection", requestId, chainId,
        title: document.title?.trim().slice(0, 120) || undefined,
        favicon: pageFaviconUrl(),
      });
      // Durable storage also covers a result published before this listener starts.
      const result = await waitForStorageResult<{
        success: boolean; accounts?: string[]; error?: string; code?: number;
      }>(`dappConnectionResult:${requestId}`, null);
      if (!result.success || !result.accounts?.length) {
        fail(result.error || "Connection was not approved", result.code ?? 4100); return;
      }
    }
    // Re-read both target and account after user review; never switch to a UI default.
    resolved = await readChain();
    if (!resolved?.rpcUrl || resolved.hidden) {
      fail(`Chain ${chainId} is not supported`, 4902); return;
    }
    const authorized = await chrome.runtime.sendMessage({ type: "getDappAccounts", chainId });
    if (revision !== getPermissionRevision() || authorized?.success !== true || !authorized.accounts?.length) {
      fail("Site permission or account support changed during the request", 4100); return;
    }
    if (authorized.accountTypes?.[0] === "bankr" && !resolved.isBankrSupported) {
      fail("This network is not supported by Bankr accounts", 4200); return;
    }
    bridgeState.siteAccounts = authorized.accounts;
    bridgeState.siteTypes = authorized.accountTypes;
    // Keep existing renderer synchronization; unconnected documents no longer inherit this value.
    await chrome.storage.sync.set({ chainName: resolved.name });
    if (revision !== getPermissionRevision()) {
      fail("Site permission changed during the request", 4100); return;
    }
    const previousChainName = bridgeState.chainName;
    bridgeState.dappConnected = true;
    setProviderChain(resolved.name, chainId);
    if (previousChainName !== resolved.name) notifyDappChainSwitch(chainId, resolved.name);
    post("switchEthereumChain", { id: msg?.id, chainId });
  } catch (error) {
    fail(error instanceof Error ? error.message : "Network switch failed", 4100);
  } finally {
    switchPending = false;
  }
}

interface AddChainMessage {
  id: string;
  chainId: number;
  chainName?: string;
  nativeCurrency?: { name: string; symbol: string; decimals: number };
  rpcUrls?: string[];
  blockExplorerUrls?: string[];
}

function postAddChainFailure(id: string, error: string, code?: number): void {
  post("addEthereumChainResult", { id, success: false, error, code });
}

export function existingAddChainNeedsApproval(
  chainId: number,
  networksInfo: NetworksInfo | undefined,
): boolean {
  return getResolvedChainById(chainId, networksInfo)?.hidden === true;
}

async function handleAddChain(msg: AddChainMessage): Promise<void> {
  const { id, chainId, chainName, nativeCurrency, rpcUrls, blockExplorerUrls } = msg;
  if (!(await hasConnectedAccount())) {
    postAddChainFailure(id, "Connect this site before adding networks", 4100);
    return;
  }
  const { networksInfo } = (await chrome.storage.sync.get(
    "networksInfo",
  )) as { networksInfo?: NetworksInfo };
  const resolved = getResolvedChainById(chainId, networksInfo);
  if (resolved && !existingAddChainNeedsApproval(chainId, networksInfo)) {
    const shouldSwitch =
      (bridgeState.siteTypes?.[0] ?? bridgeState.accountType) !== "bankr" ||
      resolved.isBankrSupported === true;
    if (shouldSwitch) {
      bridgeState.chainName = resolved.name;
      bridgeState.chainId = chainId;
      await chrome.storage.sync.set({ chainName: resolved.name });
    }
    post("addEthereumChainResult", {
      id,
      success: true,
      chainId,
      shouldSwitch,
    });
    if (shouldSwitch) post("switchEthereumChain", { chainId });
    return;
  }

  const requestId = providerRequestId();
  waitForStorageResult<{
    success: boolean;
    error?: string;
    code?: number;
    chainName?: string;
    shouldSwitch?: boolean;
  }>(
    `addChainResult:${requestId}`,
    null,
  )
    .then((result) => {
      if (result.success && result.chainName) {
        if (result.shouldSwitch !== false) {
          bridgeState.chainName = result.chainName;
          bridgeState.chainId = chainId;
          chrome.storage.sync
            .set({ chainName: result.chainName })
            .catch(() => undefined);
        }
        post("addEthereumChainResult", {
          id,
          success: true,
          chainId,
          shouldSwitch: result.shouldSwitch,
        });
        if (result.shouldSwitch !== false) post("switchEthereumChain", { chainId });
        return;
      }
      postAddChainFailure(
        id,
        result.error || "User rejected",
        result.code ??
          (!result.error || /reject/i.test(result.error) ? 4001 : undefined),
      );
    })
    .catch((error) => postAddChainFailure(id, error.message));

  chrome.runtime.sendMessage({
    type: "addEthereumChain",
    requestId,
    chainId,
    chainName,
    nativeCurrency,
    rpcUrls,
    blockExplorerUrls,
    origin: providerOrigin(),
    favicon: pageFaviconUrl(),
  });
}

export async function handleAccountChainPageMessage(
  type: string,
  msg: any,
): Promise<boolean> {
  switch (type) {
    case "i_dappAccounts":
      await handleDappAccounts(msg);
      return true;
    case "i_switchEthereumChain":
      await handleSwitchChain(msg);
      return true;
    case "i_addEthereumChain":
      await handleAddChain(msg);
      return true;
    default:
      return false;
  }
}
