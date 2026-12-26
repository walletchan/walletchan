export interface ClaimEvent {
  source: "clanker" | "hook" | "v4";
  token: "WETH" | "BNKRW" | "WCHAN";
  amount: string;
  timestamp: number;
  transactionHash: string;
}

export function formatUsd(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}K`;
  if (value < 0.01 && value > 0) return `<$0.01`;
  return `$${value.toFixed(2)}`;
}
