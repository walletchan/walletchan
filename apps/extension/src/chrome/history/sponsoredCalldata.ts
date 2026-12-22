import { decodeFunctionData, keccak256, zeroHash, type Address, type Hex } from "viem";
import { decodeErc7821Batch } from "@/lib/erc7821Decode";
import { encodeBatchCalls } from "../batch/batchTxEncoding";
import { contracts } from "../rescue/contracts";
import { redemptionAbi, transfer } from "../rescue/envelope";
import type { CompletedTransaction } from "./types";

/** Only return the original request, never the payer envelope or appended transfers. */
export function sponsoredCalldata(
  entry: CompletedTransaction,
  remote: { from?: string; to?: string; input?: string; data?: string },
): string | null {
  const meta = entry.sponsoredMeta;
  const input = remote.input ?? remote.data;
  if (!meta || remote.from?.toLowerCase() !== meta.payer.toLowerCase() ||
      remote.to?.toLowerCase() !== contracts.DelegationManager.toLowerCase() ||
      typeof input !== "string" || input.length > 600_000) return null;
  try {
    const { args: [contexts, modes, executions] } = decodeFunctionData({ abi: redemptionAbi, data: input as Hex });
    if (contexts.length !== 1 || modes.length !== 1 || modes[0] !== zeroHash || executions.length !== 1) return null;
    const source = entry.tx.from.toLowerCase();
    const execution = executions[0];
    if (execution.slice(0, 42).toLowerCase() !== source || execution.slice(42, 106) !== zeroHash.slice(2)) return null;
    const calls = decodeErc7821Batch("0x" + execution.slice(106));
    const appended = meta.forwarding?.assets.length ?? 0;
    if (!calls || calls.length <= appended || calls.length - appended > 32) return null;
    const original = calls.slice(0, calls.length - appended);
    if (meta.forwarding) {
      const { recipient, assets } = meta.forwarding;
      for (const [i, asset] of assets.entries()) {
        const expected = transfer(source as Address, recipient as Address, asset);
        const call = calls[original.length + i];
        if (call.to?.toLowerCase() !== expected.to.toLowerCase() ||
            BigInt(call.value ?? 0) !== expected.value || (call.data ?? "0x") !== expected.data) return null;
      }
    }
    const target = entry.tx.to?.toLowerCase();
    let data: string;
    if (target === source) data = encodeBatchCalls(original, source).data;
    else {
      const [call] = original;
      if (original.length !== 1 || call.to?.toLowerCase() !== target ||
          BigInt(call.value ?? 0) !== BigInt(entry.tx.value || 0)) return null;
      data = call.data ?? "0x";
    }
    return keccak256(data as Hex) === meta.requestDataHash ? data : null;
  } catch {
    return null;
  }
}
