import { attachShellPort } from "../../keycardShell/exchange";
import { gridPlusOnboardingDocuments, disconnectGridPlusOnboardingDocument } from "../../gridplus/transientState";
/** Wallet-UI wake, authenticated-surface, and onboarding keepalive ports. */
import {
  bindTrustedUiKeepalivePort,
  exactPortMessage,
  type TrustedUiPortProtocolDependencies,
} from "./trustedUiPortProtocol";

export type TrustedUiPortLifecycleDependencies =
  TrustedUiPortProtocolDependencies & {
  connectEvent: { addListener: (listener: (port: any) => void) => void };
  isTrustedWalletUiSender: (sender: chrome.runtime.MessageSender) => boolean;
  isAllowedNonUiPort?: (port: any) => boolean;
  log: (message: string) => void;
};

export function registerTrustedUiPortLifecycle(
  dependencies: TrustedUiPortLifecycleDependencies,
): void {
  dependencies.connectEvent.addListener((port) => {
    if (!dependencies.isTrustedWalletUiSender(port.sender || {})) {
      if (dependencies.isAllowedNonUiPort?.(port)) return;
      port.disconnect();
      return;
    }
    if (port.name === "keycard-shell") return attachShellPort(port);
    if (port.name === "popup-wake") {
      dependencies.log("Service worker woken up by popup");
      return;
    }
    if (port.name === "onboarding-keepalive") {
      const owner = port.sender?.documentId;
      if (typeof owner === "string" && new URL(port.sender.url).pathname === "/onboarding.html") {
        gridPlusOnboardingDocuments.add(owner);
        port.onDisconnect.addListener(() => disconnectGridPlusOnboardingDocument(owner));
      }
      port.onMessage.addListener((message: unknown) => {
        if (!exactPortMessage(message, "wallet-worker-keepalive", ["type"])) {
          port.disconnect();
        }
      });
      return;
    }
    if (port.name !== "ui-keepalive") return;
    bindTrustedUiKeepalivePort(port, dependencies);
  });
}
