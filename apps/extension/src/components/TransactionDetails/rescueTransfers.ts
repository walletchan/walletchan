import type { AssetChangeRecord, CompletedTransaction, RescueHistoryMeta } from "@/chrome/history/types";

// Receipt evidence takes precedence. Some RPCs cannot return historical
// balances and some contracts emit no transfer event. Keep the requested
// assets visible separately in those cases, without claiming they settled.
export function unobservedRescueAssets(meta: RescueHistoryMeta, changes?: AssetChangeRecord) {
  return meta.assets.filter((asset) => {
    if (asset.kind === "native") return !changes?.nativeDelta?.startsWith("-");
    const token = asset.token.toLowerCase();
    if (asset.kind === "erc20") return !changes?.erc20Transfers.some(
      (t) => t.direction === "out" && t.token.toLowerCase() === token && t.amountWei !== "0",
    );
    return !changes?.nftTransfers?.some(
      (t) => t.direction === "out" && t.token.toLowerCase() === token &&
        t.standard === asset.kind && t.tokenId === asset.id && t.amount !== "0",
    );
  });
}

export function withRescueTokenHints(changes?: AssetChangeRecord, meta?: RescueHistoryMeta) {
  if (!meta || !changes) return changes;
  const erc20Transfers = changes.erc20Transfers.map((transfer) => {
    const asset = meta.assets.find((a) =>
      a.kind === "erc20" && a.token.toLowerCase() === transfer.token.toLowerCase());
    return asset && (asset.symbol || asset.decimals !== undefined) ? {
      ...transfer,
      symbol: transfer.symbol || asset.symbol,
      decimals: transfer.decimals ?? asset.decimals,
    } : transfer;
  });
  if (!erc20Transfers.length && !changes.nftTransfers?.length &&
      (!changes.nativeDelta || changes.nativeDelta === "0")) return undefined;
  return { ...changes, erc20Transfers };
}

function takeLast<T>(rows: T[], matches: (row: T) => boolean) {
  for (let i = rows.length - 1; i >= 0; i--) {
    if (matches(rows[i])) return rows.splice(i, 1)[0];
  }
}

/** Match the appended transfers from the end. A dapp can make another
 * identical payment earlier in the same request. Keep that payment, every
 * incoming leg and non-matching transfers in the ordinary receipt. */
export function splitForwardedTransfers(meta: RescueHistoryMeta, changes?: AssetChangeRecord) {
  const remaining = withRescueTokenHints(changes, meta);
  const nfts = remaining?.nftTransfers?.slice() ?? [];
  if (remaining) remaining.nftTransfers = nfts;
  const recipient = meta.recipient.toLowerCase();
  const assets = meta.assets.map((asset) => {
    const token = asset.token.toLowerCase();
    if (asset.kind === "native") {
      if (remaining?.nativeDelta === "-" + asset.amount) delete remaining.nativeDelta;
      return asset;
    }
    if (asset.kind === "erc20") {
      const transfers = remaining?.erc20Transfers ?? [];
      const match = takeLast(transfers, t => t.direction === "out" && t.token.toLowerCase() === token &&
        t.counterparty.toLowerCase() === recipient && t.amountWei === asset.amount) ??
        transfers.find(t => t.token.toLowerCase() === token);
      return {
        ...asset, symbol: match?.symbol || asset.symbol, decimals: match?.decimals ?? asset.decimals,
        logoUrl: match?.logoUrl,
      };
    }
    const sameId = (t: typeof nfts[number]) =>
      t.standard === asset.kind && t.token.toLowerCase() === token && t.tokenId === asset.id;
    const match = takeLast(nfts, t => sameId(t) && t.direction === "out" &&
      t.counterparty.toLowerCase() === recipient && t.amount === asset.amount) ?? nfts.find(sameId);
    return {
      ...asset, collection: match?.collectionName || match?.symbol,
      nftName: match?.metadata?.name, imageUrl: match?.metadata?.image,
    };
  });
  const hasChanges = (remaining?.nativeDelta && remaining.nativeDelta !== "0") || remaining?.erc20Transfers.length || nfts.length;
  return { assets, changes: hasChanges ? remaining : undefined };
}

export function rescueDetails(tx: CompletedTransaction, observed?: AssetChangeRecord) {
  const forward = tx.sponsoredMeta?.forwarding;
  if (forward && tx.sponsoredMeta) {
    const meta = { ...forward, payer: tx.sponsoredMeta.payer };
    const success = tx.status === "success";
    const title = success ? "Forwarded tokens"
      : tx.status === "failed" || tx.status === "dropped" ? "Not forwarded" : "Tokens to forward";
    const { assets, changes } = splitForwardedTransfers(meta, success ? observed : undefined);
    return { changes: success ? changes : observed, summary: { ...meta, assets, title } };
  }
  const meta = tx.rescueMeta;
  const changes = withRescueTokenHints(observed, meta);
  const summary = meta && { ...meta, assets: unobservedRescueAssets(meta, changes), title: "Selected assets" };
  return { changes, summary };
}
