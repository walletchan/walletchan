// Keep the synchronous Bungee logo cache React-free. The service worker
// imports it through chainIcons. On cold starts the UI uses fallback icons
// until storage loads and useBungeeChainsVersion triggers a refresh.

import type { BungeeChain } from "@walletchan/shared/bungee";

const CHAINS_CACHE_KEY = "bungeeChains";

const chainsMap = new Map<number, BungeeChain>();
let loadVersion = 0;
const listeners = new Set<() => void>();

function applyChains(chains: BungeeChain[]) {
  chainsMap.clear();
  for (const c of chains) {
    if (typeof c.chainId === "number" && Number.isFinite(c.chainId)) {
      chainsMap.set(c.chainId, c);
    }
  }
  loadVersion++;
  for (const l of listeners) {
    try {
      l();
    } catch {
      /* listener errors must not break siblings */
    }
  }
}

// Fire-and-forget initial load — no top-level await so import remains sync.
void (async () => {
  try {
    const stored = await chrome.storage.local.get(CHAINS_CACHE_KEY);
    const entry = stored[CHAINS_CACHE_KEY] as
      | { chains: BungeeChain[]; fetchedAt: number }
      | undefined;
    if (entry?.chains) applyChains(entry.chains);
  } catch {
    /* extension storage unavailable (e.g. tests) — cache stays empty */
  }
})();

// Keep the in-memory copy in sync with future writes (Bungee refetches,
// cross-tab updates).
try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[CHAINS_CACHE_KEY]) return;
    const next = changes[CHAINS_CACHE_KEY].newValue as
      | { chains: BungeeChain[] }
      | undefined;
    applyChains(next?.chains ?? []);
  });
} catch {
  /* non-extension context — listener API may not exist */
}

/** Synchronous lookup. Returns the Bungee chain entry for `chainId` if the
 *  cache has been loaded and the chain is supported. */
export function getBungeeChain(chainId: number): BungeeChain | undefined {
  return chainsMap.get(chainId);
}

/** Current load version — bumps every time the cache repopulates. Consumed
 *  by `useBungeeChainsVersion` (separate file) to trigger React re-renders. */
export function getBungeeChainsLoadVersion(): number {
  return loadVersion;
}

/** Subscribe to cache reloads. Returns an unsubscribe function. Framework-
 *  agnostic — the React hook is in `useBungeeChainsVersion.ts`. */
export function subscribeBungeeChains(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
