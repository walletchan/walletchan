import { fetchRpcResult } from "../network/rpcClient";

// The signed gas limit is fixed for a hash. Keep only that field after a
// details lookup, never the calldata, receipt or pending/mined status.
type Transaction = Record<string, unknown> | null;
const inFlight = new Map<string, Promise<Transaction>>();
const limits = new Map<string, string>();
const key = (rpcUrl: string, hash: string) => JSON.stringify([rpcUrl, hash.toLowerCase()]);

function gasLimit(tx: Transaction, hash: string) {
  if (typeof tx?.hash !== "string" || tx.hash.toLowerCase() !== hash.toLowerCase()) return;
  if (typeof tx.gas === "string" && /^0x[0-9a-f]{1,16}$/i.test(tx.gas)) return tx.gas;
}

export function lookupHistoryTransaction(rpcUrl: string, hash: string) {
  const id = key(rpcUrl, hash);
  const existing = inFlight.get(id);
  if (existing) return existing;
  const read = fetchRpcResult(rpcUrl, "eth_getTransactionByHash", [hash], {
    allowPrivateWithoutOrigin: true,
  }).then(result => {
    const tx = result && typeof result === "object" ? result as Record<string, unknown> : null;
    const gas = gasLimit(tx, hash);
    if (gas && !limits.has(id) && limits.size < 64) {
      limits.set(id, gas);
      const timer = setTimeout(() => limits.delete(id), 60_000);
      if (typeof timer === "object") timer.unref?.();
    }
    return tx;
  }).finally(() => inFlight.delete(id));
  inFlight.set(id, read);
  return read;
}

export async function lookupHistoryGasLimit(rpcUrl: string, hash: string): Promise<string | undefined> {
  const cached = limits.get(key(rpcUrl, hash));
  if (cached) return cached;
  const tx = await lookupHistoryTransaction(rpcUrl, hash);
  return gasLimit(tx, hash);
}
