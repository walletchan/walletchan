import { getStoredRpcUrl } from "@/lib/chains";
import { viewerSenderName } from "../dapp/onchainOrigin";
import { getDirectClient } from "./resolverSupport";
import {
  isGweiName,
  isWeiName,
  resolveContractAddress,
  resolveEns,
  resolveGwei,
  resolveWei,
} from "./resolver";
import { getEnsBrowsingSettings } from "./settingsStorage";
import type { ResolveResponse } from "./types";
import { fetchErc4804 } from "./web3url";

type Site = Extract<ResolveResponse, { ok: true }>;

// One-use handoff from the interstitial. Never persist HTML or accept a
// contract, chain or body from the URL. Reloads resolve the name afresh.
const handoffs = new Map<number, { site: Site; expires: number }>();

export function stageViewer(tabId: number, site: Site) {
  handoffs.set(tabId, { site, expires: Date.now() + 15_000 });
  if (handoffs.size > 4) handoffs.delete(handoffs.keys().next().value!);
}

export function resolveWebsite(name: string) {
  if (isGweiName(name)) return resolveGwei(name);
  if (isWeiName(name)) return resolveWei(name);
  if (/^0x[a-f0-9]{40}$/.test(name)) return resolveContractAddress(name);
  return resolveEns(name);
}

export async function loadViewer(sender: chrome.runtime.MessageSender) {
  const name = viewerSenderName(sender);
  const tabId = sender.tab?.id;
  if (!name || tabId == null || !sender.documentId)
    throw new Error("Invalid viewer");
  const settings = await getEnsBrowsingSettings();
  if (
    !settings.enabled ||
    (settings.useLocalGateway && settings.pinOnchainHtml)
  ) {
    throw new Error(
      "Browsing settings changed. Reopen the address to continue.",
    );
  }
  const staged = handoffs.get(tabId);
  handoffs.delete(tabId);
  const site =
    staged && staged.expires > Date.now() && staged.site.ensName === name
      ? staged.site
      : await resolveWebsite(name);
  if (!site.ok) throw new Error(site.error);
  if (site.ensName !== name || site.kind !== "web3" || !site.contractAddress) {
    throw new Error("This name no longer resolves to an onchain website.");
  }
  const chainId = site.contentChainId ?? 1;
  let html = site.directHtml;
  if (!html) {
    const rpc = await getStoredRpcUrl(chainId);
    if (!rpc) throw new Error("No RPC configured for the content chain.");
    const client = getDirectClient(rpc);
    const result = await fetchErc4804(client, site.contractAddress, {
      gnsGateway: true,
    });
    if (
      !result.body.length ||
      !/^\s*text\/html(?:\s*;|\s*$)/i.test(result.contentType ?? "text/html")
    ) {
      throw new Error("Expected a non-empty HTML website.");
    }
    html = new TextDecoder("utf-8", { fatal: true }).decode(result.body);
  }
  return {
    html,
    name,
    chainId,
    address: site.contractAddress,
    documentId: sender.documentId,
  };
}
