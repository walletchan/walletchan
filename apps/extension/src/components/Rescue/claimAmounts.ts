import { formatUnits, getAddress, isAddress, zeroAddress } from "viem";
import type { Holding } from "@/chrome/rescue/envelope";
import { assetId } from "@/chrome/rescue/policy";
import type { AssetChange, SimulationResult } from "@/chrome/txSimulation";
import { isUint256 } from "./nftIndex";
import { parseClaimAmount } from "./useClaimAmount";

export type IncomingClaim = {
  key: string;
  change: AssetChange;
  asset: Holding;
  amount: string;
};

export function incomingClaims(result: SimulationResult | null): IncomingClaim[] {
  if (!result?.txSuccess || result.simulationFailed) return [];
  const claims = new Map<string, IncomingClaim>();
  const changes = result.nativeChange ? [result.nativeChange, ...result.tokenChanges] : result.tokenChanges;
  for (const change of changes) {
    const { address, direction, rawDelta, decimals, nft } = change;
    if (direction !== "in" || change.simulatedDeployment || !isUint256(rawDelta) || rawDelta === "0" ||
        !Number.isInteger(decimals) || decimals < 0 || decimals > 77) continue;
    const native = change === result.nativeChange;
    if (native ? address !== "native" || decimals !== 18 || nft : !isAddress(address) || address === zeroAddress) continue;
    const token = native ? zeroAddress : getAddress(address);
    if (nft && (decimals !== 0 || !["erc721", "erc1155"].includes(nft.standard) ||
        (nft.tokenId !== null && !isUint256(nft.tokenId)) ||
        (nft.amount !== null && nft.amount !== rawDelta) ||
        (nft.standard === "erc721" && nft.tokenId !== null && rawDelta !== "1"))) continue;
    // A collection count is not a token ID. Reserve "" for manual input, since #0 is valid.
    const asset: Holding = {
      kind: nft?.standard ?? (native ? "native" : "erc20"),
      token, id: nft ? nft.tokenId ?? "" : "0", amount: rawDelta,
    };
    const key = assetId(asset);
    const prior = claims.get(key);
    if (prior && asset.kind === "erc1155" && asset.id) {
      // Multiple receiver callbacks can deliver more editions of the same ID.
      asset.amount = String(BigInt(prior.asset.amount) + BigInt(rawDelta));
    }
    // The amount printed in Estimated changes may be rounded or use a '<' prefix.
    claims.set(key, { key, change, asset, amount: formatUnits(BigInt(asset.amount), decimals) });
  }
  // A collection delta includes any IDs also captured by receiver callbacks.
  for (const { asset } of claims.values()) {
    if (!asset.id || asset.kind !== "erc721") continue;
    const key = assetId({ ...asset, id: "" });
    const collection = claims.get(key);
    if (!collection) continue;
    const missing = BigInt(collection.amount) - 1n;
    if (missing === 0n) claims.delete(key);
    else collection.amount = collection.asset.amount = String(missing);
  }
  return [...claims.values()];
}

export type ClaimEdits = Record<string, { amount?: string; ids?: string; excluded?: boolean }>;

export function selectedClaims(claims: IncomingClaim[], edits: ClaimEdits): Holding[] | null {
  const assets: Holding[] = [];
  for (const { key, change, asset } of claims) {
    const edit = edits[key];
    if (edit?.excluded) continue;
    if (asset.kind === "erc721") {
      const ids = asset.id ? [asset.id] : (edit?.ids ?? "").split(",").map(id => id.trim());
      if (BigInt(ids.length) !== BigInt(asset.amount) || !ids.every(isUint256)) return null;
      for (const id of ids) assets.push({ ...asset, id, amount: "1" });
      continue;
    }
    const id = asset.id || edit?.ids?.trim();
    const amount = edit?.amount === undefined ? asset.amount : parseClaimAmount(edit.amount, change.decimals);
    if (!isUint256(id) || !isUint256(amount) ||
        (asset.kind === "erc1155" && BigInt(amount) > BigInt(asset.amount))) return null;
    assets.push({ ...asset, id, amount });
  }
  return new Set(assets.map(assetId)).size === assets.length ? assets : null;
}
