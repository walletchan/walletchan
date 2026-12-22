/** Consume a document-bound memory ticket, then use the ordinary vault/import owners. */
import { getAuthCeremonyEpoch, runSerializedAuthTransition } from "../authTransition";
import { beginOnboardingInitialization, initializeOnboardingCredential, completeOnboardingInitialization, rollbackOnboardingInitialization } from "../onboardingInitialization";
import { isOnboardingInitializationOwner } from "../onboarding/state";
import { newPasswordPolicyError } from "../../constants/securityPolicy";
import { getGridPlusSetup } from "./setupAuthorization";
import { gridPlusSetups, gridPlusOnboardingDocuments, type GridPlusSetup } from "./transientState";
import { importGridPlusAccounts } from "./accountHandlers";
import { gridPlusId } from "./codecs";

export async function completeGridPlusOnboarding(input: Record<string, unknown>, owner: string, environment: { retireIdentity: () => Promise<void>; invalidateCaches: () => void }) {
  const password = typeof input.password === "string" ? input.password : "";
  if (newPasswordPolicyError(password, "Password")) throw new Error("A valid wallet password is required.");
  const initializationId = gridPlusId(input.initializationId);
  let ownsInitialization = false;
  let consumed: GridPlusSetup | undefined;
  try {
    await runSerializedAuthTransition(async () => {
      const setup = await getGridPlusSetup(input.deviceId, owner);
      if (!setup.onboarding || !setup.walletUid) throw new Error("Pair your Gridplus during onboarding first.");
      // Single-use consumption. The secret stays in this call's local scope while
      // normal first-credential initialization clears all globally staged state.
      gridPlusSetups.delete(setup.credential.pairingId);
      consumed = setup;
      const begun = await beginOnboardingInitialization(initializationId, environment.retireIdentity, environment.invalidateCaches);
      if (!begun.success || begun.initializationId !== initializationId) throw new Error("Wallet setup state changed.");
      ownsInitialization = true;
      if (!gridPlusOnboardingDocuments.has(owner)) throw new Error("Onboarding document closed.");
      const initialized = await initializeOnboardingCredential(initializationId, "pk-only-mode", password);
      if (!initialized.success || initialized.passwordType !== "master" ||
          !gridPlusOnboardingDocuments.has(owner) || Date.now() >= setup.expiresAt ||
          !(await isOnboardingInitializationOwner(initializationId))) throw new Error("Wallet setup expired. Connect again.");
      setup.onboarding = false;
      setup.epoch = getAuthCeremonyEpoch();
      gridPlusSetups.set(setup.credential.pairingId, setup);
    });
    const accounts = await importGridPlusAccounts(input, owner);
    const completed = await completeOnboardingInitialization(initializationId);
    if (!completed.success) throw new Error("Wallet setup did not complete safely.");
    return { account: accounts[0], accounts };
  } catch (error) {
    if (ownsInitialization) await runSerializedAuthTransition(() => rollbackOnboardingInitialization(initializationId));
    throw error;
  } finally {
    const id = typeof input.deviceId === "string" ? input.deviceId : "";
    const current = gridPlusSetups.get(id);
    if (consumed && current === consumed) gridPlusSetups.delete(id);
  }
}
