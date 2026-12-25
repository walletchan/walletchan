import type { Account } from "@/chrome/types";
import { isHardwareAccountType } from "@/chrome/hardware/accountCapabilities";
import type { DelegationReview } from "@/chrome/delegation/review";
import type { ERC5792Call } from "@/chrome/erc5792Types";
import type { SwapTxEntry } from "@/chrome/transactions/swaps/types";
import type { GasEstimate } from "@/chrome/gas/types";
import { bumpGasForEip7702Auth } from "@/chrome/gas/singlePolicy";

import { refillDestination } from "@walletchan/shared/gasTank";

export function eligibleTankAccount(account: Account | null | undefined): account is Account {
  return !!account && !account.compromised && (account.type === "seedPhrase" ||
    account.type === "privateKey" || isHardwareAccountType(account.type));
}

export function isTankBatchSigner(type: unknown): type is "seedPhrase" | "privateKey" {
  return type === "seedPhrase" || type === "privateKey";
}

export function canRefill(p: import("@/chrome/requests/pendingTxStorage").PendingTxRequest) {
  return (isTankBatchSigner(p.accountType) || isHardwareAccountType(p.accountType)) && !!p.accountId && !!p.accountAddress && (p.tx.chainId === 8453 || !!refillDestination(p.tx.chainId)) &&
    !!p.tx.to && (!p.walletConnect || (!!p.walletConnect.topic && p.walletConnect.method === "eth_sendTransaction")) && !p.replacement && !p.delegation7702Meta && !p.erc7715PermissionRevokeMeta &&
    !p.privacyShieldMeta && !p.privacyRagequitMeta && !p.privacyUnshieldMeta && (!p.parentBundleId || (p.bundleIndex !== undefined && p.id === p.parentBundleId + ":split:" + p.bundleIndex));
}


export function refillCoverage(balance:bigint, value:bigint, refill:bigint,
  gas:{gasLimit:string;maxFeePerGas:string}, maximum = BigInt(gas.gasLimit) * BigInt(gas.maxFeePerGas)) {
  if (value < 0n || value > balance) return "Insufficient balance for the transfer";
  const shortfall = maximum - (balance - value);
  if (shortfall > refill) return "Refill too small for the maximum fee";
  return undefined;
}

export type GroupReview = {
  delegation?: DelegationReview;
} & (
  | { kind: "batch"; calls: ERC5792Call[] }
  | { kind: "crossDapp"; calls: ERC5792Call[]; snapshot: import("@/chrome/crossDappBatch/storage").CrossDappBatch }
  | { kind: "swap"; sequential?: boolean; entries: SwapTxEntry[]; accountId: string; from: string; chainId: number }
);

// One outer transaction, including the same authorization overhead as the signer.
export function groupGas(estimates: GasEstimate[] | null | undefined, chainId: number, needsAuth = false) {
  const estimate = estimates?.[0];
  if (estimates?.length !== 1 || !estimate?.gasLimit || !estimate.maxFeePerGas || !estimate.maxPriorityFeePerGas) return null;
  try {
    const fee = BigInt(estimate.maxFeePerGas), tip = BigInt(estimate.maxPriorityFeePerGas);
    if (tip < 0n || fee <= 0n || tip > fee) return null;
    const gasLimit = bumpGasForEip7702Auth(chainId, BigInt(estimate.gasLimit), Number(needsAuth));
    if (gasLimit > BigInt(Number.MAX_SAFE_INTEGER) || BigInt(estimate.gasLimit) < 21000n) return null;
    return { gasLimit: String(gasLimit), maxFeePerGas: estimate.maxFeePerGas,
      maxPriorityFeePerGas: estimate.maxPriorityFeePerGas };
  } catch { return null; }
}

export function groupValue(calls: {value?: string}[]) {
  return calls.reduce((sum, call) => {
    const value = BigInt(call.value ?? "0x0");
    if (value < 0n) throw Error("Invalid transfer value");
    return sum + value;
  }, 0n);
}

export type GroupGas = import("@/chrome/transactions/localExecution").GasOverrides & {
  legs?: import("@/chrome/transactions/localExecution").GasOverrides[];
};

export function reviewGas(review: GroupReview | undefined, estimates: GasEstimate[] | null, chainId: number): GroupGas | null {
  if (review?.kind !== "swap" || !review.sequential)
    return groupGas(estimates, chainId, review?.delegation?.needsAuth);
  if (review.delegation || !estimates || estimates.length !== review.entries.length || estimates.length < 2) return null;
  const legs = [];
  for (const estimate of estimates) {
    const leg = groupGas([estimate], chainId);
    if (!leg) return null;
    legs.push(leg);
  }
  return {...legs[legs.length - 1], legs};
}

export function maximumGasCost(gas: GroupGas) {
  return (gas.legs ?? [gas]).reduce((total, leg) =>
    total + BigInt(leg.gasLimit) * BigInt(leg.maxFeePerGas), 0n);
}

export type TankPayment = {gasTankQuoteId: string; group: GroupReview};
