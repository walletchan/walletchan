/** Public setup tickets never authorize existing-wallet account mutations. */
import { getAuthCeremonyEpoch } from "../authTransition";
import { hasAuthoritativeWalletData, ONBOARDING_INITIALIZATION_KEY } from "../onboarding/state";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import { getCachedVaultKey, getPasswordType } from "../sessionCache";
import { gridPlusId } from "./codecs";
import { gridPlusSetups, gridPlusOnboardingDocuments } from "./transientState";

export async function assertFreshGridPlusOnboarding(owner: string) {
  if (!gridPlusOnboardingDocuments.has(owner)) throw new Error("Onboarding document closed. Connect again.");
  const stored = await chrome.storage.local.get(null);
  if (!gridPlusOnboardingDocuments.has(owner)) throw new Error("Onboarding document closed.");
  if (stored[ONBOARDING_INITIALIZATION_KEY] || hasAuthoritativeWalletData(stored) || getCachedVaultKey() || getPasswordType()) {
    throw new Error("GridPlus onboarding requires an empty wallet.");
  }
}

export async function getGridPlusSetup(id: unknown, owner: string) {
  const setup = gridPlusSetups.get(gridPlusId(id));
  if (!setup || setup.owner !== owner || setup.expiresAt <= Date.now() || setup.epoch !== getAuthCeremonyEpoch()) {
    throw new Error("Gridplus setup expired. Connect again.");
  }
  if (setup.onboardingOwner && !gridPlusOnboardingDocuments.has(owner)) throw new Error("Onboarding document closed.");
  if (setup.onboarding) await assertFreshGridPlusOnboarding(owner);
  else assertCurrentMasterAuthorization(setup.epoch);
  // Every await is followed by ticket/epoch validation, including document close.
  if (gridPlusSetups.get(gridPlusId(id)) !== setup || setup.expiresAt <= Date.now() || setup.epoch !== getAuthCeremonyEpoch()) throw new Error("Gridplus setup expired.");
  return setup;
}
