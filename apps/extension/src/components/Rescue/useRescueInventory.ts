import { useMemo, useState } from "react";
import type { NftIndex } from "./nftIndex";
import { groups } from "./useInventoryBalances";
import { mergeInventory, pickedId, scan, type Inventories, type PickedAsset } from "./inventoryScan";

export function useRescueInventory() {
  const [inventories, setInventories] = useState<Inventories>({});
  const [nftIndex, setNftIndex] = useState<NftIndex>();
  const [selection, setChosen] = useState<PickedAsset[]>([]);
  const [revision, setRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const all = useMemo(() => {
    const merged = new Map<string, PickedAsset>();
    for (const { chainId, rows } of groups(inventories)) {
      for (const row of rows) {
        const entry = { ...row, chainId };
        merged.set(pickedId(entry), entry);
      }
    }
    for (const row of nftIndex?.rows ?? []) merged.set(pickedId(row), row);
    return merged;
  }, [inventories, nftIndex]);
  // Keep the user's choices, but always review the latest available balances.
  const chosen = selection.map((row) => all.get(pickedId(row)) ?? row);

  async function refreshAssets(address: string, setError: (message: string) => void) {
    setRefreshing(true);
    setError("");
    try {
      const fresh = await scan(address, true);
      setInventories((current) => mergeInventory(current, fresh, chosen));
      setRevision((value) => value + 1);
    } catch {
      setError("Couldn’t refresh assets. Showing previous balances. Try again.");
    } finally {
      setRefreshing(false);
    }
  }

  function replaceInventories(next: Inventories) {
    setNftIndex(undefined);
    setInventories(next);
  }

  return { inventories, setInventories, replaceInventories, nftIndex, setNftIndex,
    all, chosen, setChosen, revision, refreshing, refreshAssets };
}
