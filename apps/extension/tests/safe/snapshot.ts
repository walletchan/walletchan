import type { SafeChainSnapshot } from "../../src/chrome/safe/types";

export function snapshot(chainId: number): SafeChainSnapshot {
  return {
    chainId,
    verifiedAtBlock: "123",
    configEpoch: `0x${"ab".repeat(32)}`,
    singleton: "0x1111111111111111111111111111111111111111",
    version: "1.4.1",
    owners: ["0x2222222222222222222222222222222222222222"],
    contractOwners: [],
    threshold: 1,
    nonce: "4",
    modules: [],
    guard: "0x0000000000000000000000000000000000000000",
    fallbackHandler: "0x3333333333333333333333333333333333333333",
    transactionService: "supported",
    capability: "approve",
  };
}

export function verifiedSnapshot(chainId: number): SafeChainSnapshot {
  return {
    ...snapshot(chainId),
    singleton: "0x3333333333333333333333333333333333333333",
    fallbackHandler: "0x4444444444444444444444444444444444444444",
  };
}
