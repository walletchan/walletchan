import { fetchReceipt } from "../../forceInclusion/receiptRpc";

// External signers normally return only a hash. Own polling for prerequisites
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
