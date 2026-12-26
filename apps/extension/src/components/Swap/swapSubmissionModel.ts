import type { SwapAccountType } from "./swapViewTypes";
import { hasAccountTypeCapability, isHardwareAccountType } from "@/chrome/hardware/accountCapabilities";

export function walletBroadcastsSwap(type: SwapAccountType) {
  return type === "privateKey" || type === "seedPhrase" || isHardwareAccountType(type);
}

export type SwapSubmissionKind =
  | "walletExecution"
  | "safeProposal"
  | "bunkerExecution"
  | "unsupported";

/**
 * Safe swaps become reviewed Safe proposals. Cross-chain Safe bridges stay
 * guarded until the receiver Safe is verified on the destination network.
 */
export function getSwapSubmissionKind(
  accountType: SwapAccountType,
  isBridge: boolean,
): SwapSubmissionKind {
  if (!hasAccountTypeCapability(accountType, "directSwap")) {
    return "unsupported";
  }
  if (accountType === "safeBunker") return isBridge ? "unsupported" : "bunkerExecution";
  if (accountType === "safe") {
    return isBridge ? "unsupported" : "safeProposal";
  }
  return "walletExecution";
}
