import { getAuthCeremonyEpoch } from "../authTransition";
import { handleUnlockWallet } from "../authHandlers";
import {
  getPasswordType,
  isWalletUnlocked,
  tryRestoreSession,
} from "../sessionCache";

/** Capture a live master/biometric-master capability for a privacy mutation. */
export async function capturePrivacyMasterAuthorization(
  authorizationError: () => Error = () => new Error("privacy-master-authorization-required"),
): Promise<string> {
  if (!isWalletUnlocked()) {
    await tryRestoreSession(handleUnlockWallet).catch(() => false);
  }
  if (!isWalletUnlocked() || getPasswordType() !== "master") {
    throw authorizationError();
  }
  return getAuthCeremonyEpoch();
}

export { assertCurrentMasterAuthorization as assertPrivacyMasterAuthorization } from "../masterAuthorization";
