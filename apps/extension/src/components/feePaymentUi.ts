import type { FeePaymentOption } from "@/chrome/feePayment/capabilities";

export function formatTokenAmount(
  baseUnits: string,
  decimals: number,
  maximumFractionDigits = 6,
): string {
  const value = BigInt(baseUnits);
  const scale = 10n ** BigInt(decimals);
  const whole = value / scale;
  const rawFraction = (value % scale).toString().padStart(decimals, "0");
  const fraction = rawFraction
    .slice(0, Math.min(decimals, maximumFractionDigits))
    .replace(/0+$/u, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export const formatUsdc = (baseUnits: string) =>
  formatTokenAmount(baseUnits, 6);

export interface NativeFeePaymentSummary {
  amount: string;
  fiat: string | null;
  /** Unrounded display cost when all calls are priced. Never used for signing. */
  estimatedUsd?: number | null;
  balance: string;
  rawBalance?: string;
  insufficient: boolean;
}

/** Sort only the display copy. Automatic fee selection still follows catalog order. */
export function orderedFeeOptions(options: readonly FeePaymentOption[], nativeBalance?: string) {
  const rank = (option: FeePaymentOption) => {
    const balance = option.id === "native" ? nativeBalance ?? option.balance : option.balance;
    if (!balance || !/^(?:[0-9]+|0x[0-9a-f]+)$/iu.test(balance)) return 1;
    return BigInt(balance) > 0n ? 0 : 2;
  };
  return [...options].sort((a, b) => rank(a) - rank(b));
}
