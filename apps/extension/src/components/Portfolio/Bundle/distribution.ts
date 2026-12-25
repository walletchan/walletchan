import { BASE_CHAIN_ID, WCHAN_TOKEN_ADDRESS } from "@walletchan/shared/contracts";
import type { AssetDisplayRow } from "../Holdings/types";

import { tokenKey, type aggregateBundle } from "./model";

export interface Share {
  isWchan?: boolean;
  wallets?: { address: string; valueUsd: number }[];
  logoUrl?: string;
  symbol: string;
  valueUsd: number;
}
export function tokenShares(
  rows: AssetDisplayRow[],
  omitted: number,
  model?: ReturnType<typeof aggregateBundle>,
): Share[] {
  const shares: Share[] = [];
  let other = omitted;
  const remainder = new Map(model?.omittedByAddress);
  const ranked = (values: Map<string, number>) =>
    Array.from(values, ([address, valueUsd]) => ({ address, valueUsd })).sort(
      (a, b) => b.valueUsd - a.valueUsd,
    );
  for (const row of rows) {
    if (row.valueUsd <= 0) continue;
    const overflow = shares.length >= 11;
    const values = overflow ? remainder : new Map<string, number>();
    if (model) {
      for (const token of row.kind === "aggregate" ? row.tokens : [row.token]) {
        for (const owner of model.contributions.get(tokenKey(token)) ?? []) {
          if (owner.valueUsd > 0)
            values.set(owner.address, (values.get(owner.address) ?? 0) + owner.valueUsd);
        }
      }
    }
    if (overflow) {
      other += row.valueUsd;
    } else {
      shares.push({
        isWchan: row.kind === "token" && row.token.chainId === BASE_CHAIN_ID &&
          row.token.contractAddress.toLowerCase() === WCHAN_TOKEN_ADDRESS.toLowerCase(),
        symbol: row.kind === "aggregate" ? row.symbol : row.token.symbol,
        logoUrl:
          row.kind === "aggregate" ? row.tokens.find((t) => t.logoUrl)?.logoUrl : row.token.logoUrl,
        valueUsd: row.valueUsd,
        wallets: ranked(values),
      });
    }
  }
  if (other > 0) shares.push({ symbol: "Other", valueUsd: other, wallets: ranked(remainder) });
  return shares.sort((a, b) => b.valueUsd - a.valueUsd);
}

type Tile = Share & { x: number; y: number; width: number; height: number };

// Split near the midpoint by value. For nearly square regions, prefer
// horizontal rows so short tickers have room. Coordinates are percentages.
export function layoutShares(shares: Share[], aspect = 2): Tile[] {
  const tiles: Tile[] = [];
  function place(group: Share[], x: number, y: number, width: number, height: number) {
    if (group.length === 1) {
      tiles.push({ ...group[0], x, y, width, height });
      return;
    }
    const sum = group.reduce((n, s) => n + s.valueUsd, 0);
    let left = group[0].valueUsd;
    let i = 1;
    while (
      i < group.length - 1 &&
      Math.abs(left + group[i].valueUsd - sum / 2) < Math.abs(left - sum / 2)
    ) {
      left += group[i++].valueUsd;
    }
    if (width * aspect >= height * 1.2) {
      const cut = (width * left) / sum;
      place(group.slice(0, i), x, y, cut, height);
      place(group.slice(i), x + cut, y, width - cut, height);
    } else {
      const cut = (height * left) / sum;
      place(group.slice(0, i), x, y, width, cut);
      place(group.slice(i), x, y + cut, width, height - cut);
    }
  }
  if (shares.length) place(shares, 0, 0, 100, 100);
  return tiles;
}
