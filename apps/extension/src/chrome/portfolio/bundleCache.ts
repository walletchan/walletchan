import { BUNDLE_KEY, readBundles } from "./bundles";
import type { DecodedPortfolioResponse } from "./apiTypes";
import { decodePortfolioResponse } from "./responsePolicy";
import { BUNDLE_TTL } from "../storage/cachePolicy";

export { BUNDLE_TTL };
const CACHE_KEY = "portfolioBundleBalancesV1";
const MAX_BYTES = 4 * 1024 * 1024;

type Entry = { timestamp: number; data: DecodedPortfolioResponse };

export async function readBundleBalances(addresses: string[]) {
  const entries = (await chrome.storage.local.get(CACHE_KEY))[CACHE_KEY];
  const hits = new Map<string, Entry>();
  const now = Date.now();
  for (const address of addresses) {
    const entry = entries?.[address];
    if (!Number.isFinite(entry?.timestamp) || entry.timestamp > now || now - entry.timestamp >= BUNDLE_TTL) continue;
    try {
      hits.set(address, { timestamp: entry.timestamp, data: decodePortfolioResponse(entry.data) });
    } catch {
      // A malformed display entry is a miss for this address only.
    }
  }
  return hits;
}

export function saveBundleBalance(address: string, data: DecodedPortfolioResponse, signal: AbortSignal) {
  const timestamp = Date.now();
  return navigator.locks.request(BUNDLE_KEY, async () => {
    const members = [...new Set((await readBundles()).flatMap(bundle => bundle.addresses))];
    if (signal.aborted || !members.includes(address)) return;
    const entries = await readBundleBalances(members);
    if (signal.aborted) return;
    entries.set(address, { timestamp, data });
    const newest = [...entries].sort((a, b) => b[1].timestamp - a[1].timestamp);
    let remaining = MAX_BYTES;
    const bounded: Record<string, Entry> = {};
    for (const [key, entry] of newest.slice(0, 32)) {
      const bytes = new TextEncoder().encode(JSON.stringify([key, entry])).length;
      if (bytes > remaining) continue;
      remaining -= bytes;
      bounded[key] = entry;
    }
    await chrome.storage.local.set({ [CACHE_KEY]: bounded });
  });
}
