import type { GridPlusClient } from "./sdk";
import type { GridPlusAccount, GridPlusCredential } from "./types";
import { gridPlusOperations } from "./operation";

export interface GridPlusRecovery {
  id: string;
  account: GridPlusAccount;
  client: GridPlusClient;
  epoch: string;
  generation: string;
  deviceId: string;
  customRelay: boolean;
  expiresAt: number;
}
export const gridPlusRecoveries = new Map<string, GridPlusRecovery>();

export interface GridPlusSetup {
  client: GridPlusClient;
  credential: GridPlusCredential;
  epoch: string;
  owner: string;
  expiresAt: number;
  walletUid?: string;
  onboarding?: boolean;
  onboardingOwner?: string;
}

/** No auth/storage imports: session teardown can synchronously revoke this state. */
export const gridPlusSetups = new Map<string, GridPlusSetup>();
export const gridPlusOnboardingDocuments = new Set<string>();
export function disconnectGridPlusOnboardingDocument(owner: string) {
  gridPlusOnboardingDocuments.delete(owner);
  for (const [id, setup] of gridPlusSetups) if (setup.owner === owner && setup.onboardingOwner) gridPlusSetups.delete(id);
}
export function clearGridPlusTransientState() {
  gridPlusSetups.clear();
  gridPlusRecoveries.clear();
  gridPlusOperations.invalidate();
}
