import { isCanonicalUsdc } from "@/constants/canonicalTokens";
import { USDC_LOGO_URL } from "@/constants/externalUrls";
import { isBatchSend, receiptSendTokens } from "@/chrome/history/sendTokens";
import type { AddressContact } from "@/chrome/contactBook/repository";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";
import type { Account } from "@/chrome/types";

function nonEmpty(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function buildActivityAddressLabels(
  accounts: readonly Account[],
  contacts: readonly AddressContact[],
): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();

  for (const account of accounts) {
    const displayName = nonEmpty(account.displayName);
    const address = account.address.toLowerCase();
    if (displayName && !labels.has(address)) labels.set(address, displayName);
  }

  for (const contact of contacts) {
    const label = nonEmpty(contact.label);
    if (label) labels.set(contact.address.toLowerCase(), label);
  }

  return labels;
}

export function getLiveActivityAddressLabel(
  address: string,
  labels: ReadonlyMap<string, string> | undefined,
): string | null {
  return labels?.get(address.toLowerCase()) ?? null;
}

export function formatActivityAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function getBatchSendIdentity(tx: CompletedTransaction, nativeSymbol?: string) {
  if (!isBatchSend(tx)) return null;
  const tokens = tx.sendTokens ?? receiptSendTokens(tx, tx.assetChanges?.erc20Transfers ?? []);
  const inputs = tokens
    .map(token => token.symbol?.trim() || (token.native ? nativeSymbol : undefined))
    .filter(Boolean)
    .join(", ");
  return { intent: tx.origin, inputs, action: inputs ? "Send " + inputs : tx.origin };
}

export function isGroupedSwap(tx: CompletedTransaction): boolean {
  // Older compact records retained the count in place of the sell symbol.
  return (tx.bridge?.routes?.length ?? 0) > 1 || (tx.swapMeta?.sellTokenSymbols?.length ?? 0) > 1 ||
    /^\d+ tokens$/.test(tx.swapMeta?.sellTokenSymbol ?? "");
}

// Earlier Gas Tank approvals were saved without a favicon. Match the asset
// by chain and contract rather than trusting a token that calls itself USDC.
export function approvalToken(tx: CompletedTransaction) {
  if (!tx.origin.startsWith("Approve ") || !tx.tx.to) return;
  if (isCanonicalUsdc(tx.chainId, tx.tx.to)) {
    return { symbol: "USDC", logoUrl: USDC_LOGO_URL };
  }
  if (tx.favicon) return { symbol: tx.origin.slice("Approve ".length).split(" ")[0], logoUrl: tx.favicon };
}

/** The wallet records the intended trade even when the router decodes as an allowance call. */
export function getActivitySwapIdentity({ bridge, swapMeta, origin }: CompletedTransaction) {
  if (swapMeta?.tankFunding) return { intent: "Gas Tank top up", inputs: undefined };
  const symbols = bridge?.routes?.map(route => route.symbol) ?? swapMeta?.sellTokenSymbols;
  const inputs = symbols?.join(", ");
  const sell = symbols && symbols.length > 1 ? symbols.length + " tokens" : swapMeta?.sellTokenSymbol;
  if (bridge) {
    if (!sell && origin.startsWith("Bridge ") && origin.includes(" → ")) return { intent: origin, inputs };
    const action = sell ? "Bridge " + sell : "Bridge";
    const intent = bridge.destinationChainName ? action + " → " + bridge.destinationChainName : action;
    return { intent, inputs };
  }
  return swapMeta ? { intent: `Swap ${sell} → ${swapMeta.buyTokenSymbol}`, inputs } : null;
}
