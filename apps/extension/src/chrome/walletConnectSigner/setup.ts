import type { BackgroundAccountManagementDependencies } from "../background/accountManagementRouter";
import { manageConnection } from "./pairing";

export async function setup(message: Record<string, unknown>, sender: chrome.runtime.MessageSender,
  dependencies: BackgroundAccountManagementDependencies) {
  if (!dependencies.isTrustedWalletUiSender(sender)) return { success: false };
  const owner = message.initializationId;
  let scope;
  if (owner !== undefined) {
    const { isOnboardingInitializationOwner, hasAuthoritativeWalletData } = await import("../onboarding/state");
    if (typeof owner !== "string" || !sender.url || new URL(sender.url).pathname !== "/onboarding.html" ||
        !await isOnboardingInitializationOwner(owner)) throw new Error("Wallet setup expired. Start again.");
    scope = { owner, document: sender.documentId ?? sender.tab?.id };
    if (typeof message.action === "string" && ["start", "status", "cancel"].includes(message.action)) {
      const epoch = dependencies.getAuthCeremonyEpoch();
      if (hasAuthoritativeWalletData(await chrome.storage.local.get(null))) throw new Error("Wallet already initialized");
      const result = await manageConnection(message, epoch, () => {
        if (dependencies.getAuthCeremonyEpoch() !== epoch) throw new Error("Wallet setup changed");
      }, scope);
      return { success: true, ...result };
    }
  }
  if (await dependencies.resolvePasswordType(dependencies.handleUnlockWallet) !== "master") {
    throw new Error("Unlock with your master password to connect a wallet");
  }
  const epoch = dependencies.getAuthCeremonyEpoch();
  const result = await manageConnection(message, epoch, () => dependencies.assertCurrentMasterAuthorization(epoch), scope);
  if ("account" in result) void dependencies.sendRuntimeMessage({ type: "accountsUpdated" }).catch(() => {});
  return { success: true, ...result };
}
