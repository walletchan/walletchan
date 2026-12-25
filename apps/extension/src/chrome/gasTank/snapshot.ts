import { selectedTankSeed } from "./selection";
import { tankSeedId } from "@/constants/gasTank";
import { isHardwareAccountType } from "../hardware/accountCapabilities";
import type { Address } from "../feePayment/pimlicoTypes";
import { getAccountById, getSeedGroups } from "../accountStorage";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import { resolveMasterMnemonicAccess } from "../mnemonic/masterAccess";
import { getMnemonic } from "../mnemonic/operations";
import type { Review } from "./review";
import { deriveGasTankAddress, signWithdrawal } from "./identity";
import { readTankUsdc } from "./balance";

const defaults = {
  getAccountById, getSeedGroups, selectedTankSeed, resolveMasterMnemonicAccess,
  assertCurrentMasterAuthorization, getMnemonic, readTankUsdc,
};

async function source(accountId: string, deps = defaults, approvedGroup?: string) {
  const account = await deps.getAccountById(accountId);
  if (!account || account.compromised || (account.type !== "seedPhrase" && account.type !== "privateKey" && !isHardwareAccountType(account.type)))
    throw new Error("No eligible account");
  const groups = await deps.getSeedGroups();
  const id = approvedGroup !== undefined
    ? groups.find(g => g.id === approvedGroup)?.id
    : tankSeedId(groups, groups.length > 1 ? await deps.selectedTankSeed() : undefined);
  if (!id) throw new Error("No eligible seed");
  return id;
}

// Keep the mnemonic and vault capability out of the network continuation.
async function withSource<T>(accountId: string, deps: typeof defaults, use: (phrase: string, group: string, epoch: string) => T, approvedGroup?: string) {
  const access = await deps.resolveMasterMnemonicAccess();
  if (!access.success) throw new Error("Master access required");
  const group = await source(accountId, deps, approvedGroup);
  deps.assertCurrentMasterAuthorization(access.authEpoch);
  const phrase = await deps.getMnemonic(group, {
    password: access.password, mnemonicKey: access.mnemonicKey, legacyVaultKey: access.vaultKey,
  });
  deps.assertCurrentMasterAuthorization(access.authEpoch);
  if (!phrase) throw new Error("Missing seed");
  return use(phrase, group, access.authEpoch);
}

export function resolveTank(accountId: string, deps = defaults): Promise<Tank> {
  return withSource(accountId, deps, tankFromSeed(accountId));
}

function tankFromSeed(accountId: string) {
  return (phrase: string, group: string, epoch: string): Tank =>
    ({ accountId, group, epoch, address: deriveGasTankAddress(phrase) });
}

// Once approved, the original send belongs to its refill even after a Settings switch.
// This lookup only resumes the send. It cannot authorize a new tank debit.
export async function checkRefillSource(accountId: string, approvedGroup: string) {
  if (!approvedGroup || await source(accountId, defaults, approvedGroup) !== approvedGroup)
    throw Error("The approved Gas Tank changed.");
}

export type Tank = { accountId: string; group: string; epoch: string; address: Address };

export async function assertTank(tank: Tank) {
  if (await source(tank.accountId) !== tank.group) throw new Error("Seed changed");
  assertCurrentMasterAuthorization(tank.epoch);
}

export function assertLiveReview(review: Review | import("./baseRefill").BaseReview) {
  assertCurrentMasterAuthorization(review.tank.epoch);
  if (Date.now() >= review.expiresAt) throw new Error("Withdrawal expired");
}

export function signReviewedWithdrawal(review: Review | import("./baseRefill").BaseReview) {
  const { tank } = review;
  return withSource(tank.accountId, defaults, (phrase, group, epoch) => {
    if (tank.epoch !== epoch || group !== tank.group)
      throw new Error("Gas Tank changed");
    return signWithdrawal(phrase, review, () => assertLiveReview(review));
  });
}

export async function gasTankSnapshot(accountId: string, deps = defaults, kind: "display" | "picker" = "display") {
  // A per-tab account can differ from the global selection. Recheck the
  // requesting account, recovery seed and master authorization throughout.
  const tank = await resolveTank(accountId, deps);
  const recheck = async () => {
    if (await source(accountId, deps) !== tank.group) throw new Error("Seed changed");
    deps.assertCurrentMasterAuthorization(tank.epoch);
  };
  await recheck();
  const balance = await deps.readTankUsdc(tank.address, recheck, { tank, kind });
  await recheck();
  return { success: true as const, balance: balance.toString() };
}

export async function getGasTankBalance(accountId: string, forReview = false) {
  return gasTankSnapshot(accountId, defaults, forReview ? "picker" : "display");
}

export async function authorizeRefill(tank: Tank, quote: unknown, intent: import("./relayPolicy").RefillIntent,
  expiresAt: number) {
  const { signTankRefill } = await import("./identity");
  return withSource(tank.accountId, defaults, (phrase, group, epoch) => {
    if (group !== tank.group || epoch !== tank.epoch || tank.address !== intent.tank) throw Error("Tank changed");
    return signTankRefill(phrase, intent, quote, () => {
      assertCurrentMasterAuthorization(epoch);
      if (Date.now() >= expiresAt) throw Error("Quote expired");
    });
  });
}
