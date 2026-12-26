import { routeRescue, BACKGROUND_RESCUE_MESSAGE_TYPES } from "./rescueRouter";
/** Ordered main-listener policy and transport delegation pipeline. */

import { handleEnsBrowsingMessage } from "../ensBrowsing";
import { handleExplorerTransactionMessage } from "../explorerTransaction/messageRouter";
import { validateExternalProviderMessage } from "../provider/messageValidation";
import { isTrustedWalletUiSender } from "../trustedWalletUiSender";
import { classifyBackgroundMessage } from "./messageAccessPolicy";
import type { BackgroundRouteComposition } from "./composition/routes";

function channelDecision(
  result: { handled: false } | { handled: true; keepChannelOpen: boolean },
): boolean | undefined {
  return result.handled ? result.keepChannelOpen : undefined;
}

export function createBackgroundMessagePipeline(
  routes: BackgroundRouteComposition,
): (
  message: any,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: any) => void,
) => boolean {
  return (message, sender, sendResponse) => {
    // ENS browsing owns its interstitial/banner/settings messages before the
    // wallet/provider audience gate and falls through for everything else.
    if (handleEnsBrowsingMessage(message, sender, sendResponse)) {
      return true;
    }

    if (handleExplorerTransactionMessage(message, sender, sendResponse)) {
      return true;
    }

    const trustedWalletUi = isTrustedWalletUiSender(sender);
    const audience = classifyBackgroundMessage(message?.type);

    if (!trustedWalletUi && audience !== "provider") {
      sendResponse({ success: false, error: "Unauthorized" });
      return false;
    }

    if (!trustedWalletUi) {
      const validation = validateExternalProviderMessage(message);
      if (!validation.valid) {
        routes.rejectExternalProviderRequest(
          message,
          sendResponse,
          validation.error || "Invalid provider request",
          -32602,
        );
        return false;
      }
    }

    if (
      !trustedWalletUi &&
      routes.rejectExternalProviderRequestDuringErc7715Lock(
        message,
        sendResponse,
      )
    ) {
      return false;
    }

    if (trustedWalletUi && BACKGROUND_RESCUE_MESSAGE_TYPES.includes(message?.type)) {
      routeRescue(message, sendResponse, sender.documentId);
      return true;
    }

    // A handled synchronous response returns false and must stop dispatch.
    const decision =
      channelDecision(routes.routeBackgroundAuthMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundBankrCredentialMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundOnboardingMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundPrivacyMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundPrivacyRecoveryMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundAccountStateMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundContactBookMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundSettingsMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundDappPermissionMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundProviderRpcMessage(message, sender)) ??
      channelDecision(routes.routeBackgroundWalletConnectSessionMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundWatchAssetMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundChainPromptMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundSigningRequestMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundTransactionExecutionMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundSwapExecutionMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundSponsoredTransferMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundTransactionStatusMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundAccountManagementMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundLedgerMessage(message, sendResponse)) ??
      channelDecision(routes.routeGridPlusMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundSafeBunkerMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundTrezorMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundSafeAccountMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundSafeProposalMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundSecretManagementMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundBatchRequestMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundDelegationMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundCrossDappBatchMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundErc7715PermissionMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundGasSimulationMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundSwapBridgeDataMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundTokenDataMessage(message, sender, sendResponse)) ??
      channelDecision(routes.routeBackgroundChatMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundClearSigningMessage(message, sendResponse)) ??
      channelDecision(routes.routeBackgroundResetMessage(message, sendResponse));
    if (decision !== undefined) return decision;

    if (message.type && typeof message.type === "string") {
      console.warn(`[WalletChan] Unknown message type: ${message.type}`);
    }
    return false;
  };
}
