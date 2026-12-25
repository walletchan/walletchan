import { eligibleTankAccount } from "@/constants/gasTank";
import { needsGroupCheck, activeTank, readRegistry, sameTank, tankKey, tanksFor, type TankRef } from "./registry";
import { checkPermission, refillPermission, type RefillPermission } from "./permissions";
import { refillSize } from "./refillPreference";
import type { Address } from "../feePayment/pimlicoTypes";
import { getAccountById, getSeedGroups } from "../accountStorage";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import { resolveMasterMnemonicAccess } from "../mnemonic/masterAccess";
import { getMnemonic } from "../mnemonic/operations";
import type { Review } from "./review";
import { deriveGasTankAddress, signWithdrawal } from "./identity";
import { readTankUsdc } from "./balance";

const defaults = {
  getAccountById, getSeedGroups, readRegistry, resolveMasterMnemonicAccess,
  assertCurrentMasterAuthorization, getMnemonic, readTankUsdc,
};

async function eligibleGroups(accountId: string, deps = defaults) {
  const account = await deps.getAccountById(accountId);
  if (!eligibleTankAccount(account))
    throw new Error("No eligible account");
  return deps.getSeedGroups();
}

async function source(accountId: string, deps = defaults, permission?: RefillPermission, displayId?: string) {
  if (permission) {
    await checkPermission(accountId, permission);
    return { group: permission.group, index: permission.index };
  }
  const [groups, registry] = await Promise.all([eligibleGroups(accountId, deps), deps.readRegistry()]);
  if (needsGroupCheck(groups, registry)) throw Error("Seed changed");
  if (displayId !== undefined) {
    const match = tanksFor(groups, registry).find(entry => tankKey(entry) === displayId);
    if (!match) throw Error("Seed changed");
    return { group: match.group, index: match.index };
  }
  const ref = activeTank(groups, registry);
  if (!ref) throw new Error("No eligible seed");
  return ref;
}

// Keep the mnemonic and vault capability out of the network continuation.
async function withSource<T>(accountId: string, deps: typeof defaults, use: (phrase: string, ref: TankRef, epoch: string) => T, permission?: RefillPermission, displayId?: string) {
  const access = await deps.resolveMasterMnemonicAccess();
  if (!access.success) throw new Error("Master access required");
  const ref = await source(accountId, deps, permission, displayId);
  deps.assertCurrentMasterAuthorization(access.authEpoch);
  const phrase = await deps.getMnemonic(ref.group, {
    password: access.password, mnemonicKey: access.mnemonicKey, legacyVaultKey: access.vaultKey,
  });
  deps.assertCurrentMasterAuthorization(access.authEpoch);
  if (!phrase) throw new Error("Missing seed");
  return use(phrase, ref, access.authEpoch);
}

export function resolveTank(accountId: string, deps = defaults, permission?: RefillPermission): Promise<Tank> {
  return withSource(accountId, deps, tankFromSeed(accountId, permission), permission);
}

function tankFromSeed(accountId: string, permission?: RefillPermission) {
  return (phrase: string, ref: TankRef, epoch: string): Tank =>
    ({ accountId, ...ref, epoch, permission, address: deriveGasTankAddress(phrase, ref.index) });
}

// Once approved, the original send belongs to its refill even after a Settings switch.
// This lookup only resumes the send. It cannot authorize a new tank debit.
export async function checkRefillSource(accountId: string, approvedGroup: string) {
  if (!approvedGroup || !(await eligibleGroups(accountId)).some(g => g.id === approvedGroup))
    throw Error("The approved Gas Tank changed.");
}

export type Tank = TankRef & { permission?: RefillPermission; accountId: string; epoch: string; address: Address };

export async function assertTank(tank: Tank) {
  if (!sameTank(await source(tank.accountId, defaults, tank.permission), tank)) throw new Error("Seed changed");
  assertCurrentMasterAuthorization(tank.epoch);
}

export function assertLiveReview(review: Review | import("./baseRefill").BaseReview) {
  assertCurrentMasterAuthorization(review.tank.epoch);
  if (Date.now() >= review.expiresAt) throw new Error("Withdrawal expired");
}

export function signReviewedWithdrawal(review: Review | import("./baseRefill").BaseReview) {
  const { tank } = review;
  return withSource(tank.accountId, defaults, (phrase, ref, epoch) => {
    if (tank.epoch !== epoch || !sameTank(ref, tank))
      throw new Error("Gas Tank changed");
    return signWithdrawal(phrase, review, () => assertLiveReview(review));
  }, tank.permission);
}

export async function gasTankSnapshot(accountId: string, deps = defaults, kind: "display" | "picker" = "display", displayId?: string) {
  // A per-tab account can differ from the global selection. Recheck the
  // requesting account, recovery seed and master authorization throughout.
  const permission = kind === "picker" ? await refillPermission(accountId) : undefined;
  const tank = await withSource(accountId, deps, tankFromSeed(accountId, permission), permission, displayId);
  const recheck = async () => {
    if (!sameTank(await source(accountId, deps, permission, displayId), tank)) throw new Error("Seed changed");
    deps.assertCurrentMasterAuthorization(tank.epoch);
  };
  await recheck();
  const [balance, minimum] = await Promise.all([
    deps.readTankUsdc(tank.address, recheck, { tank, kind }),
    permission && refillSize(tank),
  ]);
  await recheck();
  return { success: true as const, balance: balance.toString(), ...(permission && { minimum, tankName: permission.tankName }) };
}

export async function getGasTankBalance(accountId: string, forReview = false, displayId?: string) {
  return gasTankSnapshot(accountId, defaults, forReview ? "picker" : "display", forReview ? undefined : displayId);
}

export async function authorizeRefill(tank: Tank, quote: unknown, intent: import("./relayPolicy").RefillIntent,
  expiresAt: number) {
  if (!tank.permission || tank.permission.address !== intent.recipient.toLowerCase()) throw Error("Gas Tank permission required");
  const { signTankRefill } = await import("./identity");
  return withSource(tank.accountId, defaults, (phrase, ref, epoch) => {
    if (!sameTank(ref, tank) || epoch !== tank.epoch || tank.address !== intent.tank) throw Error("Tank changed");
    return signTankRefill(phrase, intent, quote, tank, () => {
      assertCurrentMasterAuthorization(epoch);
      if (Date.now() >= expiresAt) throw Error("Quote expired");
    });
  }, tank.permission);
}
