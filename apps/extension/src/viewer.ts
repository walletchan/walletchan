import { onchainOrigin, viewerName } from "./chrome/dapp/onchainOrigin";
import { buildHostedGatewayUrl } from "./chrome/ensBrowsing/gateway";
import { initializeBridgeState } from "./chrome/provider/contentBridge/initialization";
import {
  resetDisconnectedChain,
  UNCONNECTED_ADDRESS,
} from "./chrome/provider/contentBridge/bridgeState";
import { PAGE_TO_CONTENT_MESSAGE_TYPES } from "./chrome/provider/contentBridge/messagePolicy";
import { installPageToRuntimeBridge } from "./chrome/provider/contentBridge/pageRouter";
import { startProviderRequestSurfaceTracking } from "./chrome/provider/contentBridge/requestSurface";
import { bindViewerTransport } from "./chrome/provider/contentBridge/transport";
import { acceptedContentMessageType } from "./chrome/provider/inpage/resultPolicy";
import {
  MAX_PROVIDER_REQUEST_CHARS,
  serializedJsonLength,
} from "./chrome/provider/limits";

const statusLine = document.querySelector("p")!;
const gateway = document.querySelector("button")!;

async function openWebsite() {
  const name = viewerName(location.href);
  if (!name || window !== top) throw new Error("Invalid website address.");
  const origin = onchainOrigin(name)!;
  document.title = name + " · WalletChan";
  document.querySelector("strong")!.textContent = name;
  const params = new URL(location.href).searchParams;
  gateway.disabled = false;
  gateway.onclick = () => {
    const url = buildHostedGatewayUrl(
      "web3",
      name,
      params.get("path") || "/",
      params.get("query") || "",
      location.hash,
    );
    void chrome.runtime.sendMessage({ type: "ens-open-on-gateway", url });
  };
  const [site, provider] = await Promise.all([
    chrome.runtime.sendMessage({ type: "ens-viewer-load" }),
    fetch(chrome.runtime.getURL("static/js/inpage.js")).then((r) => r.text()),
  ]);
  if (site?.name !== name || !site.html || !site.documentId)
    throw new Error(site?.error || "Website unavailable.");
  document.querySelector("small")!.textContent =
    "Direct RPC · " + (site.chainId === 1 ? "Ethereum" : "Sepolia");
  document.querySelector("small")!.title = site.address;
  bindViewerTransport(site.documentId, origin);
  const init = (await initializeBridgeState()) ?? {
    address: UNCONNECTED_ADDRESS,
    chainId: 1,
  };
  const frame = document.createElement("iframe");
  frame.title = name;
  frame.sandbox.add("allow-scripts");
  frame.src = chrome.runtime.getURL("onchain-sandbox.html");
  const { port1, port2 } = new MessageChannel();
  installPageToRuntimeBridge();
  startProviderRequestSurfaceTracking();
  port1.onmessage = ({ data }) => {
    if (
      !PAGE_TO_CONTENT_MESSAGE_TYPES.has(data?.type) ||
      !data.msg ||
      typeof data.msg !== "object"
    )
      return;
    const size = serializedJsonLength(data);
    if (size === null || size > MAX_PROVIDER_REQUEST_CHARS) return;
    window.postMessage({ type: data.type, msg: data.msg }, "*");
  };
  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    // Chain requests use dedicated listeners outside the main result router.
    if (
      acceptedContentMessageType(event) ||
      [
        "switchEthereumChain",
        "switchEthereumChainError",
        "addEthereumChainResult",
      ].includes(event.data?.type)
    ) {
      port1.postMessage(event.data);
    }
  });
  // tabs.sendMessage targets content scripts, not extension documents.
  let last = init;
  let revision = 0;
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (
      area === "sync"
        ? !changes.chainName &&
          !changes.networksInfo &&
          !changes.activeAccountId
        : !changes.dappPermissions && !changes.accounts && !changes.tabAccounts
    )
      return;
    if (
      changes.dappPermissions?.oldValue?.[origin] &&
      !changes.dappPermissions.newValue?.[origin]
    ) {
      resetDisconnectedChain(true);
    }
    const current = ++revision;
    const next = (await initializeBridgeState()) ?? {
      address: UNCONNECTED_ADDRESS,
      chainId: 1,
    };
    if (revision !== current) return;
    if (next.address !== last.address) {
      port1.postMessage({
        type: "accountsChanged",
        msg: {
          accounts: next.address === UNCONNECTED_ADDRESS ? [] : [next.address],
        },
      });
    }
    if (next.chainId !== last.chainId)
      port1.postMessage({ type: "setChainId", msg: { chainId: next.chainId } });
    last = next;
  });
  frame.addEventListener(
    "load",
    () => {
      frame.contentWindow!.postMessage(
        { html: site.html, provider, init, hash: location.hash },
        "*",
        [port2],
      );
    },
    { once: true },
  );
  window.addEventListener("pagehide", () => port1.close(), { once: true });
  statusLine.replaceWith(frame);
}

openWebsite().catch((error) => {
  statusLine.textContent = error.message;
});
