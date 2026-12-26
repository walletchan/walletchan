import { fetchReceipt } from "../../forceInclusion/receiptRpc";

export function matchesSwapReceipt(receipt: { transactionHash?: unknown; status?: unknown } | null, hash: string) {
  return typeof receipt?.transactionHash === "string" &&
    receipt.transactionHash.toLowerCase() === hash.toLowerCase() &&
    ["0x0", "0x1", "success", "reverted", 0, 1, 0n, 1n].some(status => receipt.status === status);
}

// Async submission normally returns only a hash. Own polling for prerequisites
// until they settle or we hand them back to Activity without continuing.
export async function waitForPrerequisite(rpcUrl: string, hash: string) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const receipt = await fetchReceipt(rpcUrl, hash).catch(() => null);
    if (Date.now() >= deadline) break;
    if (receipt) return receipt;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  return null;
}
