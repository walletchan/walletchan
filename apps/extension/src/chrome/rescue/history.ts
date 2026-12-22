import { tokenDisplayHints } from "../history/tokenDisplayHints";
import { keccak256, type Hex } from "viem";
import { getChainConfig } from "@/constants/chainRegistry";
import type { CompletedTransaction, RescueHistoryMeta, SponsoredHistoryMeta } from "../history/types";
import { contracts } from "./contracts";
import { assetId, type Review, type Selection } from "./policy";

// Only display hints cross from the picker. The worker supplies every asset
// identity and base-unit amount from its validated, single-use review.
export function rescueHistoryMeta(
  review: Pick<Review, "payer" | "recipient" | "assets">, selected: Selection["assets"],
): RescueHistoryMeta {
  return {
    payer: review.payer,
    recipient: review.recipient,
    assets: review.assets.map((holding) => {
      if (holding.kind !== "erc20") return holding;
      const hint = selected.find((asset) => assetId(asset) === assetId(holding));
      return { ...holding, ...tokenDisplayHints(hint) };
    }),
  };
}

// History strips calldata. Pin the original request so details can recover
// only those calls from the mined envelope, without storing delegation bytes.
export function sponsoredHistoryMeta(
  payer: string, data: string | undefined, forwarding?: SponsoredHistoryMeta["forwarding"],
): SponsoredHistoryMeta {
  return {
    payer,
    requestDataHash: keccak256((data || "0x") as Hex),
    ...(forwarding && { forwarding }),
  };
}

export function guidedRescueEntry(
  review: Review, rescueMeta: RescueHistoryMeta, hash: Hex, accepted: boolean,
): CompletedTransaction {
  const chainId = review.chainId ?? 1;
  return {
    id: `rescue:${chainId}:${hash}`,
    status: "pending",
    // Activity and receipt enrichment follow the asset owner. Never expose
    // the payer's nonce or signed delegation as an ordinary replaceable send.
    tx: { from: review.source, to: contracts.DelegationManager, value: "0x0", chainId },
    accountId: review.sourceId,
    origin: "WalletChan",
    favicon: null,
    functionName: "Rescue funds",
    chainId,
    chainName: getChainConfig(chainId).name,
    createdAt: Date.now(),
    txHash: hash,
    broadcastUncertain: !accepted,
    rescueMeta,
  };
}
