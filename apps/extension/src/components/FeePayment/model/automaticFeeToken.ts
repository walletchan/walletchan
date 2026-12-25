import type { FeePaymentOption } from "@/chrome/feePayment/capabilities";
import type { FeePaymentTokenId } from "@/chrome/feePayment/tokens";

/** Catalog order is deterministic; unknown balances must never trigger spending. */
export function automaticFeeToken(
  options: readonly FeePaymentOption[],
  nativeInsufficient: boolean,
  disabled: boolean,
  tank?: { coversMinimum?: boolean },
): FeePaymentTokenId | "check-tank" | "gas-tank" | null {
  const knownInsufficient = nativeInsufficient || options.some(option => option.id === "native" && option.insufficientBalance === true);
  if (!knownInsufficient || disabled) return null;
  if (tank && tank.coversMinimum === undefined) return "check-tank";
  if (tank?.coversMinimum) return "gas-tank";
  return options.find((option) => {
    if (option.id === "native" || !option.available || !option.balance) return false;
    try {
      return BigInt(option.balance) > 0n;
    } catch {
      return false;
    }
  })?.id ?? null;
}
