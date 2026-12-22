import { SEND_ICON_LIMIT, SEND_TOKEN_LIMIT } from "../../history/sendTokens";
import type { SwapTxEntry } from "./types";

/** Prefer specialized metadata, then the final intent after setup/approval calls. */
export function selectSwapHistoryEntry(
  transactions: SwapTxEntry[],
): SwapTxEntry | undefined {
  return transactions.find((transaction) => transaction.bridge) ??
    transactions.find((transaction) => transaction.swapMeta) ??
    transactions[transactions.length - 1];
}

/** A wrapped transaction has one source hash, but each Socket route settles separately. */
export function groupHistoryMetadata(transactions: SwapTxEntry[]) {
  const main = selectSwapHistoryEntry(transactions);
  const swaps = transactions.flatMap((entry) => entry.swapMeta ?? []);
  const routes = transactions.flatMap((entry) => entry.bridge ? [{
    requestHash: entry.bridge.requestHash!,
    routeName: entry.bridge.routeName,
    symbol: entry.swapMeta?.sellTokenSymbol ?? entry.origin,
  }] : []);
  const bridge = main?.bridge && routes.length > 1
    ? { ...main.bridge, requestHash: undefined, routeName: undefined, routes }
    : main?.bridge;
  const swapMeta = swaps.length > 1
    ? {
        ...swaps[0], sellTokenSymbol: swaps.length + " tokens", sellTokenLogo: null,
        ...(!bridge && { sellTokenSymbols: swaps.map(swap => swap.sellTokenSymbol) }),
      }
    : swaps[0];
  const send = transactions.length > 1 && transactions.every((entry) => entry.origin.startsWith("Send "));
  const origin = send ? "Send " + transactions.length + " tokens"
    : bridge && routes.length > 1 ? "Bridge " + routes.length + " tokens → " + bridge.destinationChainName
    : swaps.length > 1 ? "Swap " + swaps.length + " tokens → " + swaps[0].buyTokenSymbol
    : main?.origin;
  const sendTokens = send ? transactions.slice(0, SEND_TOKEN_LIMIT).map(({ origin, favicon, tx }, index) => ({
    symbol: origin.slice(5).trim().slice(0, 32),
    logoUrl: index < SEND_ICON_LIMIT && favicon && favicon.length <= 2048 ? favicon : undefined,
    native: !tx.data || tx.data === "0x",
  })) : undefined;
  return { bridge, swapMeta, sendTokens, origin, favicon: send || swaps.length > 1 ? null : main?.favicon };
}
