import { feeTierIndex, feeTiers } from "@walletchan/shared/feeTiers";

const unit = 10n ** 18n;
export const minimumShares = feeTiers.map(tier => tier.minimum);

// Eligibility uses raw vault shares. Never round a balance before comparison.
export function feeTier(balance: bigint | null) {
  if (balance === null) return null;
  const index = feeTierIndex(balance);
  const floor = minimumShares[index];
  const next = minimumShares[index + 1];
  return {
    index,
    balance,
    remaining: next ? next - balance : 0n,
    progress: next ? Number((balance - floor) * 10_000n / (next - floor)) / 10_000 : 1,
  };
}

export type FeeTier = ReturnType<typeof feeTier>;

export function compactShares(raw: bigint, roundUp = false) {
  const [scale, suffix] = raw >= minimumShares[3] ? [unit * 1_000_000_000n, "B"] as const
    : raw >= unit * 1_000_000n ? [unit * 1_000_000n, "M"] as const
    : raw >= unit * 1_000n ? [unit * 1_000n, "K"] as const : [unit, ""] as const;
  if (raw > 0n && raw < unit / 100n) return "<0.01";
  const hundredths = (raw * 100n + (roundUp ? scale - 1n : 0n)) / scale;
  return String(Number(hundredths) / 100) + suffix;
}
