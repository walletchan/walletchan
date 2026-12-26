import { chartToken } from "./chartToken";
import {
  acceptedRuntimeMessageType,
} from "./messagePolicy";
import {
  bridgeState,
  getPermissionRevision,
  getChainRevision,
  setProviderChain,
  resetDisconnectedChain,
} from "./bridgeState";

export function installRuntimeToPageForwarding(): void {
  let refresh = 0;
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "readChartToken" && _sender.id === chrome.runtime.id &&
        window === window.top && message.url === location.href) {
      sendResponse(chartToken(document, new URL(location.href)) ?? null);
      return;
    }
    const type = acceptedRuntimeMessageType(message);
    if (!type) return;

    switch (type) {
      case "setAddress":
      case "setAccount":
        // Wallet metadata stays in the isolated world. Only the worker's
        // exact-origin projection can change the page's account list.
        bridgeState.address = message.msg.address;
        bridgeState.displayAddress = message.msg.displayAddress;
        if (type === "setAccount") {
          bridgeState.accountId = message.msg.accountId;
          bridgeState.accountType = message.msg.accountType;
        }
        break;
      case "dappAccountsChanged": {
        const current = ++refresh;
        const revision = getPermissionRevision();
        void chrome.runtime.sendMessage({ type: "getDappAccounts" }).then(result => {
          if (current !== refresh || revision !== getPermissionRevision() || !result?.success) return;
          const accounts = result.accounts;
          if (!Array.isArray(accounts)) return;
          bridgeState.siteAccounts = accounts;
          bridgeState.siteTypes = result.accountTypes;
          bridgeState.dappConnected = accounts.length > 0;
          window.postMessage({ type: "accountsChanged", msg: { accounts } }, "*");
        }).catch(() => {});
        break;
      }
      case "setChainId": {
        const revision = getPermissionRevision();
        const chainRevision = getChainRevision();
        void chrome.runtime.sendMessage({ type: "getDappAccounts", chainId: message.msg.chainId })
          .then((result) => {
            if (revision !== getPermissionRevision() || chainRevision !== getChainRevision()) return;
            if (result?.success !== true || !result.accounts?.length) {
              resetDisconnectedChain();
              return;
            }
            bridgeState.dappConnected = true;
            setProviderChain(message.msg.chainName, message.msg.chainId);
            window.postMessage(
              { type: "setChainId", msg: { chainId: message.msg.chainId } }, "*",
            );
          }).catch(() => {
            if (revision === getPermissionRevision() && chainRevision === getChainRevision()) resetDisconnectedChain();
          });
        break;
      }
      case "getInfo":
        sendResponse(bridgeState);
        break;
      case "dappPermissionRevoked":
        resetDisconnectedChain(true);
        window.postMessage(
          { type: "accountsChanged", msg: { accounts: [] } },
          "*",
        );
        break;
    }
  });
}
