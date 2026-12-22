import type { Account } from "../types";

export const GRIDPLUS_7702_DISABLED_ERROR = "EIP-7702 is disabled for this Gridplus account.";
export function isGridPlus7702Disabled(account: Account | null | undefined): boolean {
  return account?.type === "gridplus" && account.eip7702Disabled === true;
}

// Invalidate signatures prepared before a preference change, including disable/re-enable.
// Worker restart clears both these revisions and any in-flight signing work.
const revisions = new Map<string, number>();
const changing = new Set<string>();
/** Block new signing work while the persisted preference write is pending. */
export function beginGridPlus7702PreferenceChange(accountId: string): () => void {
  changing.add(accountId);
  invalidateGridPlus7702Execution(accountId);
  return () => {
    changing.delete(accountId);
    invalidateGridPlus7702Execution(accountId);
  };
}
export function invalidateGridPlus7702Execution(accountId: string): void {
  revisions.set(accountId, (revisions.get(accountId) ?? 0) + 1);
}
export function captureGridPlus7702Guard(accountId: string): () => void {
  const revision = revisions.get(accountId) ?? 0;
  return () => {
    if (changing.has(accountId) || (revisions.get(accountId) ?? 0) !== revision) {
      throw new Error("Gridplus EIP-7702 setting changed. Review the request again.");
    }
  };
}

/** A zero-address, empty self-call only removes delegation and remains available. */
export function gridPlusTransactionRequires7702(tx: {
  from: string; to?: string | null; data?: string; value?: string;
  authorizationList?: readonly { address: string }[];
}): boolean {
  const self = !!tx.to && tx.to.toLowerCase() === tx.from.toLowerCase();
  const hasData = !!tx.data && tx.data !== "0x";
  const revoke = tx.authorizationList?.length === 1 && /^0x0{40}$/i.test(tx.authorizationList[0].address) &&
    self && !hasData && BigInt(tx.value || "0") === 0n;
  return !revoke && (!!tx.authorizationList?.length || (self && hasData));
}
