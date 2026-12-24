import { isAddress } from "viem";

export const BUNDLE_KEY = "portfolioBundlesV1";
export interface Bundle {
  id: string;
  name: string;
  addresses: string[];
  history: { timestamp: number; totalValueUsd: number }[];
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
    return {
      ...item,
      addresses: normalizeAddresses(item.addresses),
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
    const history = old?.addresses.join() === members.join() ? old.history : [];
    return [{ id, name: name.trim(), addresses: members, history }, ...items.filter((b) => b.id !== id)];
  });
}

const HOUR = 3600000;
export function appendPoint(
  items: Bundle[],
  id: string,
  members: string,
  totalValueUsd: number,
  timestamp: number,
) {
  const current = items.find((b) => b.id === id && b.addresses.join() === members);
  if (!current || !Number.isFinite(totalValueUsd)) return;
  const last = current.history.at(-1);
  if (last && timestamp - last.timestamp < HOUR) return;
  const history = current.history.filter((p) => p.timestamp >= timestamp - 8 * 24 * HOUR);
  history.push({ timestamp, totalValueUsd });
  return items.map((b) => (b === current ? { ...b, history } : b));
}
