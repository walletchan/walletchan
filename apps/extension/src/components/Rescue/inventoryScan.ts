import { getAddress, isAddress, zeroAddress, type Address } from "viem";
import type { PortfolioToken, DefiPosition } from "@/chrome/portfolio/api";
import { getPortfolioTokenKey } from "@/chrome/portfolio/hiddenTokens";
import { loadPortfolioTokenCatalog, type PortfolioTokenCatalog } from "@/chrome/portfolio/tokenCatalog";
import { isNativeToken } from "@/chrome/portfolio/catalogTransforms";
import type { CompletedTransaction } from "@/chrome/history/types";
import type { Asset } from "@/chrome/rescue/envelope";
import { RESCUE_CHAIN_IDS } from "@/chrome/rescue/capabilities";
import { assetId } from "@/chrome/rescue/policy";
import { getResolvedChainById } from "@/lib/chains";
import type { IndexedNft } from "./nftIndex";
import { isFunded } from "../MultiToken/model";

export type Candidate = Asset &
  Partial<Pick<IndexedNft, "collection" | "quantity" | "nftName" | "imageUrl" | "spam">> & {
    info?: PortfolioToken;
    hidden?: boolean;
    custom?: boolean;
    unverified?: boolean;
  };
export type PickedAsset = Candidate & { chainId: number };
export const pickedId = (row: PickedAsset) => row.chainId + ":" + assetId(row);
export type Inventory = {
  owner: Address;
  chainId: number;
  rows: Candidate[];
  positions: DefiPosition[];
  incomplete: boolean;
};
export type Inventories = Partial<Record<number, Inventory>>;

export function groupInventory(
  address: string,
  catalog: PortfolioTokenCatalog,
  history: CompletedTransaction[],
): Inventories {
  const owner = getAddress(address);
  const inventories: Inventories = {};
  const rows = new Map<number, Map<string, Candidate>>();
  const ensure = (chainId: number) => {
    if (!inventories[chainId]) {
      inventories[chainId] = {
        owner,
        chainId,
        rows: [],
        positions: [],
        incomplete: catalog.apiUnavailable || catalog.omittedTokenCount > 0,
      };
      rows.set(chainId, new Map());
    }
    return inventories[chainId];
  };
  function add(chainId: number, row: Candidate) {
    ensure(chainId);
    rows.get(chainId)!.set(assetId(row), row);
  }

  for (const chainId of RESCUE_CHAIN_IDS)
    add(chainId, { kind: "native", token: zeroAddress, id: "0", unverified: true });
  for (const info of catalog.tokens) {
    const { chainId, contractAddress } = info;
    const key = getPortfolioTokenKey(chainId, contractAddress);
    const native = isNativeToken(info);
    const custom = catalog.customTokenKeys.has(key);
    if (!native && !isAddress(contractAddress, { strict: false })) continue;
    const unverified = !isFunded(info);
    if (unverified && !native && !custom && !catalog.recentReceivedTokenKeys.has(key)) continue;
    add(chainId, {
      info,
      custom,
      unverified,
      kind: native ? "native" : "erc20",
      token: native ? zeroAddress : getAddress(contractAddress),
      id: "0",
      hidden: catalog.hiddenTokenKeys.has(key),
    });
  }
  for (const tx of history) {
    if (tx.tx.from?.toLowerCase() !== owner.toLowerCase()) continue;
    for (const nft of tx.assetChanges?.nftTransfers ?? []) {
      if (nft.direction === "in" && isAddress(nft.token))
        add(tx.chainId, { kind: nft.standard, token: getAddress(nft.token), id: nft.tokenId });
    }
  }
  for (const position of catalog.defiPositions) ensure(position.chainId).positions.push(position);
  for (const [chainId, assets] of rows) ensure(chainId).rows = [...assets.values()];
  return inventories;
}

// A portfolio refresh must not lose manually entered NFTs or repeat an
// optional third-party lookup. History can still contribute new NFTs.
export function mergeInventory(current: Inventories, fresh: Inventories, chosen: PickedAsset[]): Inventories {
  const result = { ...fresh };
  for (const group of Object.values(fresh)) {
    if (!group) continue;
    const old = current[group.chainId];
    if (!old || old.owner !== group.owner) continue;
    const ids = new Set(group.rows.map(assetId));
    const extra = old.rows.filter((row) =>
      (row.kind === "erc721" || row.kind === "erc1155") && !ids.has(assetId(row)));
    // An indexer can omit a selected token. Recheck it by RPC instead of
    // continuing to display its previous amount or dropping the selection.
    for (const row of chosen) {
      if (row.chainId !== group.chainId || row.kind !== "erc20" || !row.info || ids.has(assetId(row))) continue;
      extra.push({
        ...row,
        unverified: true,
        info: { ...row.info, balance: "0", balanceFormatted: "0", valueUsd: 0 },
      });
    }
    result[group.chainId] = { ...group, rows: [...group.rows, ...extra] };
  }
  return result;
}

export async function scan(address: string, refreshing = false): Promise<Inventories> {
  const [catalog, history] = await Promise.all([
    loadPortfolioTokenCatalog(address, { forceRefresh: true, enrich: false, includeHidden: true }),
    chrome.runtime.sendMessage({ type: "getTxHistory" }).catch(() => []),
  ]);
  if (refreshing && catalog.apiUnavailable) throw Error("Portfolio unavailable");
  return groupInventory(address, catalog, Array.isArray(history) ? history : []);
}

export function assetLabel(a: Candidate, chainId = 1) {
  if (a.kind === "native")
    return getResolvedChainById(chainId, undefined)?.nativeCurrency.symbol ?? a.info?.symbol ?? "native";
  if (a.kind === "erc20") return a.info?.symbol ?? "ERC-20";
  return (a.kind === "erc721" ? "ERC-721" : "ERC-1155") + " #" + a.id;
}
