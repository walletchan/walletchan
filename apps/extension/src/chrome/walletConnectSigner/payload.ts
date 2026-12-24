import { keccak256, toHex } from "viem";
import type { TransactionParams } from "../bankr/submission";
import type { GasOverrides } from "../transactions/localExecution";

export function remoteTransaction(tx: TransactionParams, address: string, gas?: GasOverrides) {
  if (tx.nonce != null || (tx.from && tx.from.toLowerCase() !== address.toLowerCase())) {
    throw new Error("Invalid remote transaction sender or nonce");
  }
  const reviewed = gas ? { ...tx, gas: gas.gasLimit, gasPrice: undefined,
    maxFeePerGas: gas.maxFeePerGas, maxPriorityFeePerGas: gas.maxPriorityFeePerGas } : tx;
  const request: Record<string, string> = { from: address, chainId: toHex(tx.chainId) };
  if (tx.to) request.to = tx.to;
  if (tx.data) request.data = tx.data;
  for (const field of ["value", "gas", "gasPrice", "maxFeePerGas", "maxPriorityFeePerGas"] as const) {
    const value = reviewed[field];
    if (value != null) request[field] = toHex(BigInt(value));
  }
  return { request, reviewed: { ...reviewed, from: address } };
}

// Fees and nonce are chosen by the original wallet. Bind the intended call independently.
export function callFingerprint(from: string, to: string | null, value: string, input: string) {
  return keccak256(toHex(JSON.stringify([
    from.toLowerCase(), to?.toLowerCase() ?? null, BigInt(value).toString(), input.toLowerCase(),
  ])));
}
