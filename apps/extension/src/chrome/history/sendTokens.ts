import type { AssetTransferRecord, CompletedTransaction, SendToken } from "./types";

export const SEND_ICON_LIMIT = 3;
export const SEND_TOKEN_LIMIT = 10;

export function isBatchSend(tx: CompletedTransaction): boolean {
  return !tx.swapMeta && !tx.bridge && !tx.rescueMeta && !tx.transferMeta &&
    tx.replacement?.kind !== "cancel" && /^Send (?:[2-9]|[1-9]\d+) tokens$/.test(tx.origin);
}

/** Older batches have only the receipt. Ignore incoming transfers and repeated logs. */
export function receiptSendTokens(tx: CompletedTransaction, transfers: AssetTransferRecord[]): SendToken[] {
  const tokens: SendToken[] = [];
  if (tx.assetChanges?.nativeDelta?.startsWith("-")) tokens.push({ native: true });
  const count = Number(tx.origin.split(" ")[1]);
  const seen = new Set<string>();
  for (const { direction, token, symbol, logoUrl } of transfers.slice(0, SEND_TOKEN_LIMIT)) {
    if (tokens.length >= count || tokens.length >= SEND_TOKEN_LIMIT) break;
    if (direction !== "out" || seen.has(token.toLowerCase()) || (!symbol && !logoUrl)) continue;
    seen.add(token.toLowerCase());
    tokens.push({ symbol, logoUrl: tokens.length < SEND_ICON_LIMIT ? logoUrl : undefined });
  }
  return tokens;
}
