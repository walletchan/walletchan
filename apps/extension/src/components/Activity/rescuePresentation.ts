import type { CompletedTransaction, RescueHistoryMeta } from "@/chrome/history/types";
import { VIEM_CHAINS } from "@/constants/chainRegistry";
import { appendTokenSymbol, formatTokenBaseUnits } from "@/lib/tokenAmountFormat";
import type { ActivityPresentation } from "./activityModel";

export function rescuePresentation(
  tx: CompletedTransaction, { assets }: RescueHistoryMeta,
): ActivityPresentation {
  const native = VIEM_CHAINS[tx.chainId]?.nativeCurrency;
  const first = assets[0];
  const label = first.kind === "native" ? native?.symbol ?? "Native"
    : first.kind === "erc20" ? first.symbol || "ERC-20"
    : first.kind === "erc721" ? "ERC-721" : "ERC-1155";
  const singleToken = assets.length === 1 && (first.kind === "native" || first.kind === "erc20");
  const decimals = first.kind === "native" ? native?.decimals : first.decimals;
  const amount = singleToken && decimals !== undefined ? formatTokenBaseUnits(first.amount, decimals) : null;
  const summary = assets.length > 1 ? `${label} +${assets.length - 1}` : label;
  const value = amount ? appendTokenSymbol(amount, label)
    : assets.length > 1 ? `${assets.length} assets` : singleToken ? label : "1 NFT";
  return {
    originHostname: null,
    intent: "Rescue funds",
    context: singleToken ? tx.chainName : `${tx.chainName} · ${summary}`,
    value,
    compactValue: value,
  };
}

export function forwardingPresentation(tx: CompletedTransaction) {
  const assets = tx.sponsoredMeta?.forwarding?.assets;
  if (!assets?.length) return null;
  const label = tx.status === "success" ? "Forwarded"
    : tx.status === "failed" || tx.status === "dropped" ? "Not forwarded" : "Forwarding";
  const symbols = assets.map(a => a.kind === "native" ? VIEM_CHAINS[tx.chainId]?.nativeCurrency.symbol ?? "Native"
    : a.kind === "erc20" ? a.symbol || "ERC-20" : a.kind === "erc721" ? "ERC-721" : "ERC-1155");
  const shown = symbols.slice(0, 2).join(", ");
  return { label, summary: symbols.length > 2 ? shown + " +" + (symbols.length - 2) : shown, full: symbols.join(", ") };
}
