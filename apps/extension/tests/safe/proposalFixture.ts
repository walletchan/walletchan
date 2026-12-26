import { buildSafeTransaction } from "../../src/chrome/safe/transactionBuilder";
import type { SafeProposalRecord } from "../../src/chrome/safe/types";

export const safeAddress = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;
export const target = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as const;
export function proposalAt(
  nonce: bigint,
  state: SafeProposalRecord["state"] = "draft",
  callTarget = target,
  { value, now }: { value: `${bigint}`; now: number } = { value: "0", now: 1 },
): SafeProposalRecord {
  const built = buildSafeTransaction({
    chainId: 8453,
    safeAddress,
    safeVersion: "1.4.1",
    nonce,
    calls: [{ to: callTarget, value, data: "0x", operation: 0 }],
  });
  return {
    version: 1,
    id: `8453:${safeAddress}:${built.safeTxHash}`,
    chainId: 8453,
    safeAccountId: "safe-account",
    safeAddress,
    safeTxHash: built.safeTxHash,
    safeVersion: "1.4.1",
    safeConfigEpoch: `0x${"12".repeat(32)}`,
    verifiedAtBlock: "12",
    calls: built.calls,
    transaction: built.transaction,
    state,
    confirmations: [],
    route: { kind: "wallet" },
    createdAt: now,
    updatedAt: now,
    ...(state === "blocked" ? { error: `Future Safe nonce ${nonce}; executable nonce is 4` } : {}),
  };
}
