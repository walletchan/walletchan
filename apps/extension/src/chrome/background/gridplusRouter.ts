import { gridPlusDeviceMessage } from "../gridplus/errors";
import { completeGridPlusOnboarding } from "../gridplus/onboarding";
import { beginGridPlusSetup, beginGridPlusOnboardingSetup, pairGridPlusSetup, scanGridPlusSetup, importGridPlusAccounts, cancelGridPlusSetup } from "../gridplus/accountHandlers";
import { GRIDPLUS_BUILD_ENABLED } from "../../app/buildFeatures";
import { isTrustedWalletUiSender } from "../trustedWalletUiSender";

export const BACKGROUND_GRIDPLUS_MESSAGE_TYPES = ["gridPlusSet7702Enabled", "gridPlusOnboardingBegin", "gridPlusCompleteOnboarding", "gridPlusBegin", "gridPlusReconnect", "gridPlusPair", "gridPlusScan", "gridPlusImport", "gridPlusCancel"] as const;

export function routeGridPlusMessage(message: Record<string, unknown>, sender: chrome.runtime.MessageSender,
  sendResponse: (response: unknown) => void, environment?: Parameters<typeof completeGridPlusOnboarding>[2]) {
  const type = message?.type;
  if (typeof type !== "string" || !(BACKGROUND_GRIDPLUS_MESSAGE_TYPES as readonly string[]).includes(type)) return { handled: false as const };
  if (!GRIDPLUS_BUILD_ENABLED || !isTrustedWalletUiSender(sender) || !sender.documentId) {
    sendResponse({ success: false, error: "GridPlus setup is unavailable." });
    return { handled: true as const, keepChannelOpen: false };
  }
  if ((type === "gridPlusOnboardingBegin" || type === "gridPlusCompleteOnboarding") && new URL(sender.url!).pathname !== "/onboarding.html") {
    sendResponse({ success: false, error: "GridPlus onboarding is unavailable." });
    return { handled: true as const, keepChannelOpen: false };
  }
  const owner = sender.documentId;
  const action = async () => {
    switch (type) {
      case "gridPlusSet7702Enabled": return (await import("../gridplus/preferences")).setGridPlus7702Preference(message);
      case "gridPlusOnboardingBegin": return beginGridPlusOnboardingSetup(message, owner);
      case "gridPlusCompleteOnboarding":
        if (!environment) throw new Error("GridPlus onboarding is unavailable.");
        return completeGridPlusOnboarding(message, owner, environment);
      case "gridPlusReconnect": return (await import("../gridplus/reconnect")).reconnectGridPlus(message, owner);
      case "gridPlusBegin": return beginGridPlusSetup(message, owner);
      case "gridPlusPair": return pairGridPlusSetup(message, owner);
      case "gridPlusScan": return { addresses: await scanGridPlusSetup(message, owner) };
      case "gridPlusImport": return { accounts: await importGridPlusAccounts(message, owner) };
      case "gridPlusCancel": return cancelGridPlusSetup(message, owner);
    }
  };
  void action().then((result) => sendResponse({ success: true, ...result })).catch((error) => {
    // SDK errors may contain HTTP bodies. Never reflect them into renderer/logs.
    sendResponse({ success: false, error: gridPlusDeviceMessage(error) ?? "Gridplus operation failed or expired. Check the device and try again." });
  });
  return { handled: true as const, keepChannelOpen: true };
}
