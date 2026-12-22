import { getResolvedChainById } from "@/lib/chains";
import { rpcFailureReason, type RpcFailureReason } from "../network/rpcDiagnostics";
import { RescueError } from "./policy";

const rpcErrors: Record<RpcFailureReason, string> = {
  rateLimit: "Too many requests. Wait a moment or switch RPCs.",
  access: "The RPC denied access. Check its API key or switch RPCs.",
  timeout: "The RPC took too long to respond. Refresh or switch RPCs.",
  unavailable: "Can’t reach the RPC. Refresh or switch RPCs.",
  invalid: "The RPC returned incomplete or invalid data. Try another RPC.",
  unsupported: "This RPC can’t run a required check. Try another RPC.",
  blockHeight: "Can’t get the latest block. Refresh or switch RPCs.",
};

export const lowFeeMessage = "The max fee is too low. Increase it or choose a gas preset.";

export function payerFundsMessage(chainId: number) {
  const symbol = getResolvedChainById(chainId, undefined)?.nativeCurrency.symbol ?? "native currency";
  return "The gas payer doesn’t have enough " + symbol + ". Choose another payer.";
}

// Only show wallet-authored text. RPC and token errors can contain untrusted
// messages, full endpoint URLs, account details or transaction payloads.
export function rescueMessage(error: unknown, fallback: string) {
  if (error instanceof RescueError) return error.message;
  const reason = rpcFailureReason(error);
  return reason ? rpcErrors[reason] : fallback;
}

export function readFailure(message: string, payerIssue?: string) {
  return new RescueError(payerIssue ? payerIssue + " " + message : message);
}

export async function checkedRead<T>(read: Promise<T>, fallback: string, payerIssue?: string): Promise<T> {
  try {
    return await read;
  } catch (error) {
    const message = rescueMessage(error, fallback);
    throw readFailure(message, payerIssue);
  }
}
