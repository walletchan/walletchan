/**
 * React subscription wrapper around the Bungee chains cache. Kept in its
 * own file so the underlying `bungeeChainCache.ts` stays React-free and
 * can be transitively imported into the service-worker background bundle
 * without dragging React in. See header of `bungeeChainCache.ts` for why.
 */

import { useSyncExternalStore } from "react";
import {
  getBungeeChainsLoadVersion,
  subscribeBungeeChains,
} from "@/lib/bungeeChainCache";

/** Re-renders consumers whenever the underlying cache reloads (initial
 *  async fetch, chrome.storage.onChanged events). Components that read
 *  `getBungeeChain` should call this so they pick up icons that arrive
 *  after their first render. */
export function useBungeeChainsVersion(): number {
  return useSyncExternalStore(
    subscribeBungeeChains,
    getBungeeChainsLoadVersion,
    getBungeeChainsLoadVersion,
  );
}
