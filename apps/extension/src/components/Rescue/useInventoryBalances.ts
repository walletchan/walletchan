import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { fetchOnchainBalances } from "@/chrome/portfolio/onchainBalances";
import { getHiddenPortfolioTokenKeys, getPortfolioTokenKey } from "@/chrome/portfolio/hiddenTokens";
import { CUSTOM_TOKENS_STORAGE_KEY, getCustomTokens } from "@/chrome/tokens/customTokenStorage";
import { getResolvedChainById } from "@/lib/chains";
import { useNetworks } from "@/contexts/NetworksContext";
import { customTokenPlaceholder } from "@/chrome/portfolio/tokenCatalog";
import { getAddress, isAddress } from "viem";
import type { Inventories, Inventory } from "./inventoryScan";

export type UpdateInventories = Dispatch<SetStateAction<Inventories>>;
export const tokenKey = (token: PortfolioToken) => getPortfolioTokenKey(token.chainId, token.contractAddress);

export function groups(inventories: Inventories) {
  return Object.values(inventories).filter((entry): entry is Inventory => !!entry);
}

// The shared catalog supplies zero stubs for custom tokens and chains missing
// from the indexer. Paint the portfolio first, then check these against RPC.
function balanceRequests(inventories: Inventories) {
  return groups(inventories).flatMap(({ rows }) =>
    rows.flatMap((row) => (row.info && (row.custom || row.unverified) ? [row.info] : [])),
  );
}

// A local addition must not wait for the portfolio provider, replace a selected
// asset, or discard NFT discoveries.
export function syncTokens(current: Inventories, tokens: PortfolioToken[], hidden: Set<string>) {
  const result: Inventories = {};
  const missing = new Map(tokens.map((token) => [tokenKey(token), token]));
  const owner = groups(current)[0]?.owner;
  if (!owner) return current;
  for (const group of groups(current)) {
    const rows = group.rows.map((row) => {
      if (!row.info) return row;
      const key = tokenKey(row.info);
      const custom = missing.get(key);
      missing.delete(key);
      const info =
        custom && row.custom
          ? { ...row.info, name: custom.name, symbol: custom.symbol, decimals: custom.decimals }
          : row.info;
      return { ...row, info, hidden: hidden.has(key), custom: !!custom };
    });
    result[group.chainId] = { ...group, rows };
  }
  for (const [key, info] of missing) {
    if (!isAddress(info.contractAddress, { strict: false })) continue;
    const chainId = info.chainId;
    const group: Inventory = (result[chainId] ??= { chainId, owner, rows: [], positions: [], incomplete: false });
    group.rows.unshift({
      kind: "erc20",
      id: "0",
      token: getAddress(info.contractAddress),
      info,
      hidden: hidden.has(key),
      custom: true,
      unverified: true,
    });
  }
  return result;
}

export function useInventoryBalances(inventories: Inventories, setInventories: UpdateInventories) {
  const { networksInfo } = useNetworks();
  const owner = groups(inventories)[0]?.owner;
  const [requests, setRequests] = useState(() => balanceRequests(inventories));
  const [error, setError] = useState(false);

  useEffect(() => {
    let revision = 0;
    const listener = async (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local" || (!changes[CUSTOM_TOKENS_STORAGE_KEY] && !changes.hiddenPortfolioTokens)) return;
      const version = ++revision;
      try {
        const [tokens, hidden] = await Promise.all([getCustomTokens(), getHiddenPortfolioTokenKeys()]);
        if (revision !== version) return;
        const custom = tokens.map(customTokenPlaceholder);
        setInventories((current) => syncTokens(current, custom, hidden));
        if (changes[CUSTOM_TOKENS_STORAGE_KEY]) {
          setRequests((previous) => [...custom, ...previous.filter((token) => token.contractAddress === "native")]);
        }
      } catch {
        if (revision === version) setError(true);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => {
      revision++;
      chrome.storage.onChanged.removeListener(listener);
    };
  }, [setInventories]);

  // One scan per asset and endpoint, including in-flight reads. A new token,
  // relay selection or unrelated settings edit must not rescan every network.
  const requested = useRef(new Map<string, string>());
  useEffect(() => () => requested.current.clear(), []);
  useEffect(() => {
    if (!owner || !networksInfo) return;
    const active = requested.current;
    const needed = new Map<string, string>();
    const batch = requests.filter((token) => {
      const chain = getResolvedChainById(token.chainId, networksInfo);
      if (!chain?.rpcUrl || chain.hidden) return false;
      const key = tokenKey(token);
      const stamp = JSON.stringify([owner, chain.rpcUrl, token.decimals]);
      needed.set(key, stamp);
      if (active.get(key) === stamp) return false;
      active.set(key, stamp);
      return true;
    });
    for (const key of active.keys()) if (!needed.has(key)) active.delete(key);

    // Multicall native and ERC-20 balances together per chain. Prioritize
    // chains with custom tokens so slow unrelated RPCs don't delay them.
    const priority = new Set(batch.filter((t) => t.contractAddress !== "native").map((t) => t.chainId));
    async function refresh() {
      if (!owner) return;
      for (const urgent of [true, false]) {
        const chunk = batch.filter((t) => priority.has(t.chainId) === urgent && active.get(tokenKey(t)) === needed.get(tokenKey(t)));
        if (!chunk.length) continue;
        const { tokens, verifiedTokenKeys } = await fetchOnchainBalances(owner, chunk, {
          preserveZeroBalanceTokens: true,
        });
        const balances = new Map(tokens.map((t) => [tokenKey(t), t]));
        if (!verifiedTokenKeys.size || !active.size) continue;
        setInventories((current) => {
          const result = { ...current };
          for (const inventory of groups(current)) {
            const rows = inventory.rows.map((row) => {
              if (!row.info) return row;
              const key = tokenKey(row.info);
              const info = balances.get(key);
              if (!info || !verifiedTokenKeys.has(key) || active.get(key) !== needed.get(key)) return row;
              return {
                ...row,
                info: {
                  ...row.info,
                  balance: info.balance,
                  balanceFormatted: info.balanceFormatted,
                  valueUsd: row.info.priceUsd * Number(info.balance),
                },
                unverified: false,
              };
            });
            result[inventory.chainId] = { ...inventory, rows };
          }
          return result;
        });
      }
    }
    void refresh().catch(() => {
      if (active.size) setError(true);
    });
  }, [owner, networksInfo, requests, setInventories]);

  return { error };
}
