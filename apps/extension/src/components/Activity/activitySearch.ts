import type { CompletedTransaction, TxHistoryCursor, TxHistoryPage } from "@/chrome/txHistoryStorage";
import type { DappOriginDisplay } from "@/lib/dappOriginDisplay";
import { formatTimeAgo, getActivityPresentation, getActivityStatusModel, activityDateLabeler } from "./activityModel";
import { activityStatusLabel } from "./activityStatusLabel";
import { forwardingPresentation } from "./rescuePresentation";
import { getSafeRequestAction } from "../SafeApprovals/safeProposalPresentation";

const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1");

export function activityMatcher(query: string) {
  const terms = normalize(query).trim().split(/\s+/);
  return (fields: readonly (string | number | null | undefined)[]) => {
    const text = normalize(fields.join(" "));
    return terms.every(term => text.includes(term));
  };
}

export function transactionMatcher(
  query: string,
  labels: ReadonlyMap<string, string>,
  formatOrigin: (origin: string) => Pick<DappOriginDisplay, "label" | "resolvedName">,
) {
  const matches = activityMatcher(query);
  const now = new Date();
  const dateLabel = activityDateLabeler(now);
  return (tx: CompletedTransaction) => {
    const site = formatOrigin(tx.origin);
    const row = getActivityPresentation(tx, labels, site.resolvedName);
    const status = activityStatusLabel(tx, getActivityStatusModel(tx));
    const forwarded = forwardingPresentation(tx);
    const { swapMeta, bridge, clearSignedMeta: signed, transferMeta, safeBunkerMeta } = tx;
    const bunker = safeBunkerMeta?.kind === "transaction" && !swapMeta && !transferMeta
      ? getSafeRequestAction({ calls: safeBunkerMeta.calls, transaction: { nonce: 0 } }, "ETH", 18, labels, {})
      : undefined;
    return matches([
      row.intent, row.context, row.value, row.compactValue, site.label, tx.origin, tx.functionName,
      tx.note, status.label, tx.status, tx.chainName, tx.chainId, tx.txHash, tx.userOperationHash,
      tx.tx.from, tx.tx.to, tx.sendRecipient, transferMeta?.recipient, transferMeta?.symbol,
      signed?.amount, signed?.tokenSymbol, signed?.tokenAddress, signed?.counterparty,
      signed?.counterpartyLabel, signed?.counterpartyEns, signed?.contractName, signed?.intent,
      swapMeta?.sellTokenSymbol, swapMeta?.buyTokenSymbol, ...swapMeta?.sellTokenSymbols ?? [],
      bridge?.destinationChainName, bridge?.destinationTxHash, bridge?.routeName, bridge?.receiverAddress,
      ...bridge?.routes?.flatMap(route => [route.symbol, route.routeName, route.destinationTxHash]) ?? [],
      ...tx.batchCallOrigins?.map(call => call.origin) ?? [], ...tx.sendTokens?.map(token => token.symbol) ?? [],
      forwarded?.label, forwarded?.full, bunker?.intent, bunker?.counterparty,
      dateLabel(tx.createdAt), formatTimeAgo(tx.createdAt, now.getTime()),
    ]);
  };
}

// Walk compact account/network pages until a full result page or the end.
// Never hydrate every receipt, retain nonmatches, or send the query off-device.
export async function searchActivityPage(
  read: (cursor: TxHistoryCursor | null) => Promise<TxHistoryPage>,
  cursor: TxHistoryCursor | null,
  matches: (tx: CompletedTransaction) => boolean,
  isCurrent: () => boolean,
  limit: number,
  range?: ActivityDateRange | null,
): Promise<TxHistoryPage | null> {
  const items: CompletedTransaction[] = [];
  // History is descending by [createdAt, id]. Seek just past the final local day.
  if (!cursor && range && Number.isFinite(range.end) && range.end >= 0) {
    cursor = { createdAt: range.end + 1, id: "" };
  }
  while (isCurrent()) {
    const page = await read(cursor);
    if (!isCurrent()) return null;
    for (const tx of page.items) {
      if (!matches(tx)) continue;
      if (items.length === limit) {
        const { id, createdAt } = items[limit - 1];
        return { items, hasMore: true, nextCursor: { id, createdAt } };
      }
      items.push(tx);
    }
    if (!page.hasMore || !page.nextCursor || (range && page.nextCursor.createdAt < range.start)) {
      return { items, hasMore: false, nextCursor: null };
    }
    cursor = page.nextCursor;
  }
  return null;
}

export type ActivityDateRange = NonNullable<ReturnType<typeof activityDateRange>>;

export function activityDateRange(from: string, through: string) {
  if (!from && !through) return null;
  const start = from ? new Date(`${from}T00:00:00`).getTime() : -Infinity;
  const end = through ? new Date(`${through}T23:59:59.999`).getTime() : Infinity;
  return { start, end, includes: (timestamp: number) => timestamp >= start && timestamp <= end };
}
