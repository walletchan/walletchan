import { getAccountTypeCapabilities } from "@/chrome/hardware/accountCapabilities";
import type { TransactionAccountType } from "./types";

export function supportsEditableTransactionNonce(
  accountType: TransactionAccountType | undefined,
): boolean {
  return accountType !== undefined && getAccountTypeCapabilities(accountType).customNonce;
}
