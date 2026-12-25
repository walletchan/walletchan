/** Only fixed wallet copy crosses into review UI. RPC errors can include signed bytes. */
export class TransactionBroadcastRejectedError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message);
    Object.defineProperty(this, "cause", { value: cause, configurable: true });
    this.name = "TransactionBroadcastRejectedError";
  }
}

export function isTransactionBroadcastRejected(error: unknown): error is TransactionBroadcastRejectedError {
  return error instanceof TransactionBroadcastRejectedError;
}

const rejectionMessages: [RegExp, string][] = [
  [/\binsufficient funds\b|\binsufficient balance for (?:gas|transfer)\b/i,
    "Insufficient funds to cover the transaction amount and network fee."],
  [/\bintrinsic gas too low\b|\bgas limit too low\b/i, "The gas limit is too low."],
  [/\bexceeds block gas limit\b|\bgas limit exceeds (?:the )?block gas limit\b/i,
    "The gas limit exceeds the block gas limit."],
  [/\b(?:max fee per gas|fee cap) (?:is )?less than (?:the )?block base fee\b|\b(?:replacement )?transaction underpriced\b|\bgas price too low\b/i,
    "The network rejected the fee. Refresh the gas price and try again."],
  [/\bnonce too high\b/i, "The transaction nonce is too high."],
  [/\binvalid sender\b|\binvalid (?:transaction )?signature\b/i, "The network rejected the transaction signature."],
];

export function rawSendFailure(error: unknown): "unsupported" | "uncertain" | TransactionBroadcastRejectedError {
  // viem exposes the node message as details, sometimes only on a nested cause.
  // Never classify from the full formatted error when details are available.
  const messages: string[] = [];
  let unsupported = false;
  for (let e = error, depth = 0; e && typeof e === "object" && depth < 6; depth++) {
    const { code, message, details, cause } = e as Record<string, unknown>;
    const text = typeof details === "string" ? details : message;
    if (typeof text === "string") messages.push(text.slice(0, 1024));
    if (code === -32601 || code === -32602 || code === -32004) unsupported = true;
    e = cause;
  }
  const reason = messages.join("\n");
  // A duplicate or stale nonce can refer to these very bytes already landing.
  if (/already (?:known|imported|exists)|known transaction|nonce too low|nonce has already been used|timed? ?out|deadline exceeded|connection reset|socket closed/i.test(reason))
    return "uncertain";
  if (unsupported) return "unsupported";
  const match = rejectionMessages.find(([pattern]) => pattern.test(reason));
  return match ? new TransactionBroadcastRejectedError(match[1], error) : "uncertain";
}
