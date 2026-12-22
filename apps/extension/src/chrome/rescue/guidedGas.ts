import type { GasEstimateTiers, TierName } from "../gas/types";
import type { Asset, Call } from "./envelope";
import type { GasOverrides } from "../transactions/localExecution";
import { tierFromTip } from "../gas/feePolicy";
import { RescueError } from "./policy";
import { rescueFeeCap, rescueFeeTerms, type RescueRelay } from "./capabilities";

export type GasChoice = TierName | GasOverrides;
export type GuidedGas = {
  baseFee: string;
  defaultGas: string;
  estimatedGas?: string;
  tiers: GasEstimateTiers;
  tier: TierName | "custom";
};

// Use the reviewed block and route's tip. Normal preserves the rescue quote.
// Avoid separate fee-history and block requests for every selected network.
export function guidedGas(chainId: number, gas: bigint, baseFee: bigint, tip: bigint, maxFee: bigint): GuidedGas {
  const cap = rescueFeeCap(chainId);
  const slow = tierFromTip(tip > 1n ? tip / 2n : tip, "slow", baseFee);
  const boost = (tip + 1n) / 2n;
  const extra = boost < cap - maxFee ? boost : cap - maxFee;
  return {
    baseFee: String(baseFee),
    defaultGas: String(gas),
    tier: "standard",
    tiers: {
      slow: { maxFeePerGas: String(slow.maxFeePerGas), maxPriorityFeePerGas: String(slow.maxPriorityFeePerGas) },
      standard: { maxFeePerGas: String(maxFee), maxPriorityFeePerGas: String(tip) },
      fast: { maxFeePerGas: String(maxFee + extra), maxPriorityFeePerGas: String(tip + extra) },
    },
  };
}

// Local v1.3 receipts use ~210k for an empty redemption, ~240–255k
// for one transfer and ~484k for five mixed assets. The simulator measures
// only the inner calls. Allow separately for receipt checks and calldata.
export function quoteRescueGas(
  chainId: number, relay: RescueRelay, assets: Asset[], baseFee: bigint,
  networkTip: bigint | undefined, balance: bigint, choice?: GasChoice,
  calls?: Call[], measured?: bigint, contractRecipient = false,
) {
  const { tip, maxFee } = rescueFeeTerms(chainId, baseFee, networkTip, relay);
  const count = BigInt(assets.length);
  const fallback = calls ? 600000n + BigInt(calls.length) * 350000n : 320000n + count * 180000n;
  const bytes = calls?.reduce((sum, call) => sum + (call.data.length - 2) / 2, 0) ?? 0;
  const overhead = 200000n + count * 40000n + BigInt(bytes) * 32n;
  // Never send private calldata to the read RPC. For an unknown contract
  // operation without a measurement, keep the original conservative limit.
  const transferOnly = !calls || (calls.length === 1 && assets.length === 1 &&
    (calls[0].data === "0x" || (calls[0].data.length === 138 && calls[0].data.startsWith("0xa9059cbb"))));
  const execution = measured ?? (transferOnly && !contractRecipient
    ? assets.reduce((sum, a) => sum + (a.kind === "native" ? 10000n : a.kind === "erc20" ? 40000n : 55000n), 0n)
    : undefined);
  const estimate = execution === undefined ? undefined : overhead + execution;
  const buffered = estimate && (estimate * 130n + 99n) / 100n;
  const options = guidedGas(chainId, buffered && buffered <= 16777216n ? buffered : fallback, baseFee, tip, maxFee);
  if (estimate && buffered && buffered <= 16777216n) options.estimatedGas = String(estimate);
  return priceGuidedGas(chainId, relay, options, balance, choice);
}

export function validGasLimit(value: string) {
  return typeof value === "string" && /^[1-9]\d{0,7}$/.test(value) &&
    BigInt(value) >= 21_000n && BigInt(value) <= 16_777_216n;
}

export function priceGuidedGas(
  chainId: number, relay: RescueRelay, options: GuidedGas, balance: bigint, choice: GasChoice = "standard",
) {
  const custom = typeof choice === "object" && choice !== null;
  if (!custom && choice !== "slow" && choice !== "standard" && choice !== "fast")
    throw new RescueError("Choose a gas preset or enter custom fees.");
  const gas = custom ? choice.gasLimit : options.defaultGas;
  const { maxFeePerGas: maxFee, maxPriorityFeePerGas: tip } = custom ? choice : options.tiers[choice];
  if (!validGasLimit(gas) || ![maxFee, tip].every((n) => typeof n === "string" && /^(0|[1-9]\d{0,11})$/.test(n)) ||
      BigInt(maxFee) > rescueFeeCap(chainId) || BigInt(maxFee) === 0n || BigInt(tip) > BigInt(maxFee) ||
      (relay !== "public" && BigInt(tip) === 0n))
    throw new RescueError("Invalid rescue gas parameters.");
  const cost = BigInt(gas) * BigInt(maxFee);
  const currentPrice = BigInt(options.baseFee) + BigInt(tip);
  const projected = options.estimatedGas && BigInt(options.estimatedGas) <= BigInt(gas) && currentPrice <= BigInt(maxFee)
    ? String(BigInt(options.estimatedGas) * currentPrice) : undefined;
  return {
    gas, tip, maxFee, maxCost: String(cost), estimatedCost: projected,
    gasOptions: { ...options, tier: custom ? "custom" as const : choice },
    insufficientFunds: balance < cost,
    feeTooLow: BigInt(options.baseFee) + BigInt(tip) > BigInt(maxFee),
  };
}
