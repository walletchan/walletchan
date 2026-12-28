import { isAddress } from "viem";
import { appendSnapshot, type HoldingsSnapshot } from "./snapshotHistory";

export const BUNDLE_KEY = "portfolioBundlesV1";
export interface Bundle {
  id: string;
  name: string;
  addresses: string[];
  history: HoldingsSnapshot[];
  refreshOrder?: string[];
}

export function normalizeAddresses(addresses: string[]) {
  if (!addresses.length || !addresses.every((a) => typeof a === "string" && isAddress(a))) {
    throw Error("Enter a valid Ethereum address.");
  }
  return [...new Set(addresses.map((a) => a.toLowerCase()))].sort();
}

export async function readBundles(): Promise<Bundle[]> {
  const value = (await chrome.storage.local.get(BUNDLE_KEY))[BUNDLE_KEY];
  if (value == null) return [];
  if (!Array.isArray(value)) throw Error("Cannot read bundles.");
  return value.map((item: Bundle) => {
    if (
      !item ||
      typeof item.id !== "string" ||
      typeof item.name !== "string" ||
      !Array.isArray(item.addresses) ||
      !Array.isArray(item.history)
    )
      throw Error("Invalid bundle.");
    const addresses = normalizeAddresses(item.addresses);
    const order = item.refreshOrder;
    const validOrder = Array.isArray(order) && order.length === addresses.length &&
      order.every(a => typeof a === "string") && [...order].sort().every((a, i) => a === addresses[i]);
    return {
      ...item,
      addresses,
      refreshOrder: validOrder ? order : undefined,
      history: item.history.filter(
        (p) => p && Number.isFinite(p.timestamp) && Number.isFinite(p.totalValueUsd),
      ),
    };
  });
}

export function updateBundles(change: (items: Bundle[]) => Bundle[] | undefined) {
  return navigator.locks.request(BUNDLE_KEY, async () => {
    const next = change(await readBundles());
    if (next) await chrome.storage.local.set({ [BUNDLE_KEY]: next });
  });
}

export function saveBundle(id: string, name: string, addresses: string[], creating: boolean) {
  const members = normalizeAddresses(addresses);
  return updateBundles((items) => {
    const old = items.find((b) => b.id === id);
    if (!old && !creating) throw Error("Bundle removed.");
    const saved = old && old.addresses.join() === members.join()
      ? { ...old, name: name.trim() }
      : { id, name: name.trim(), addresses: members, history: [] };
    return [saved, ...items.filter((b) => b.id !== id)];
  });
}

export function appendPoint(
  items: Bundle[],
  id: string,
  members: string,
  totalValueUsd: number,
  timestamp: number,
  refreshOrder?: string[],
) {
  const current = items.find((b) => b.id === id && b.addresses.join() === members);
  if (!current || !Number.isFinite(totalValueUsd)) return;
  const history = appendSnapshot(current.history, { timestamp, totalValueUsd });
  // A manual refresh may change the ranking before another chart point is due.
  if (!history && (!refreshOrder || current.refreshOrder?.join() === refreshOrder.join())) return;
  return items.map((b) => b === current
    ? { ...b, history: history ?? b.history, refreshOrder: refreshOrder ?? b.refreshOrder }
    : b);
}
