import {
  isHardwareAccountType,
  supportsEoa7702Execution,
} from "@/chrome/hardware/accountCapabilities";

/** Transport ownership may override confirmation; hardware identity alone cannot. */
export function getBatchConfirmationAccountPolicy(
  accountType: unknown,
  hasCustomConfirmHandler: boolean,
) {
  const canBatchAccount = accountType === "bankr" || supportsEoa7702Execution(accountType);
  return {
    canBatchAccount,
    unsupportedHardware: isHardwareAccountType(accountType) && !canBatchAccount,
    canConfirmBatch: hasCustomConfirmHandler || canBatchAccount,
  };
}
