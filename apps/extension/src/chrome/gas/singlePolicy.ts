import {
  CHAIN_REGISTRY,
  NON_STANDARD_GAS_CHAIN_IDS,
} from "@/constants/chainRegistry";
import type { EstimatedFees, FeeTier, GasEstimateTier, GasEstimateTiers } from "./types";

export const GAS_CHAIN_BY_ID = new Map(
  CHAIN_REGISTRY.map((chain) => [chain.chainId, chain]),
);
export const DEFAULT_GAS_BUFFER_PCT = 20;

export function bumpGasForEip7702Auth(
  chainId: number,
  currentGas: bigint,
  authCount: number,
): bigint {
  if (authCount <= 0) return currentGas;
  const nonStandard = NON_STANDARD_GAS_CHAIN_IDS.has(chainId);
  const overhead = nonStandard ? 150_000n : 50_000n;
  const floor = nonStandard ? 300_000n : 80_000n;
  const bumped = currentGas + overhead * BigInt(authCount);
  return bumped > floor ? bumped : floor;
}

function serializeFeeTier(tier: FeeTier): GasEstimateTier {
  return {
    maxFeePerGas: tier.maxFeePerGas.toString(),
    maxPriorityFeePerGas: tier.maxPriorityFeePerGas.toString(),
  };
}

export function serializeFeeTiers(
  fees: EstimatedFees | null,
): GasEstimateTiers | undefined {
  if (!fees?.tiers) return undefined;
  return {
    slow: serializeFeeTier(fees.tiers.slow),
    standard: serializeFeeTier(fees.tiers.standard),
    fast: serializeFeeTier(fees.tiers.fast),
  };
}
