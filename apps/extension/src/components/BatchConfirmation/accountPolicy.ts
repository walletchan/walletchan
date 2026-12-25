import {
  hasAccountTypeCapability,
  isHardwareAccountType,
  supportsEoa7702Execution,
} from "@/chrome/hardware/accountCapabilities";

/** Transport ownership may override confirmation; hardware identity alone cannot. */
export function getBatchConfirmationAccountPolicy(
  accountType: unknown,
  hasCustomConfirmHandler: boolean,
) {
  const canBatchAccount = accountType === "walletConnect" || accountType === "bankr" ||
    (supportsEoa7702Execution(accountType) && hasAccountTypeCapability(accountType, "erc5792Batch"));
  return {
    canBatchAccount,
    unsupportedHardware: isHardwareAccountType(accountType) && !canBatchAccount,
    canConfirmBatch: hasCustomConfirmHandler || canBatchAccount,
  };
}
