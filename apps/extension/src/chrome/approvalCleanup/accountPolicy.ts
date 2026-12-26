export function supportsAtomicEoaApprovalCleanup(
  accountType: unknown,
): accountType is "privateKey" | "seedPhrase" | "bankr" | "gridplus" {
  return hasAccountTypeCapability(accountType, "approvalCleanupMutation");
}
import { hasAccountTypeCapability } from "../hardware/accountCapabilities";
