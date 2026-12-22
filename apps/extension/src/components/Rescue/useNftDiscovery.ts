import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { loadNftPage, type NftIndex } from "./nftIndex";

// Keep the request alive across tab switches, but never across accounts.
// The index belongs to the inventory so revisiting the tab is free.
export function useNftDiscovery(
  owner: Address | undefined,
  enabled: boolean,
  index: NftIndex | undefined,
  setIndex: (page: NftIndex) => void,
  revision: number,
) {
  const active = useRef<AbortController>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"refresh" | "page">();
  const lastRevision = useRef(revision);

  useEffect(() => {
    setBusy(false);
    setError(undefined);
    return () => {
      active.current?.abort();
      active.current = undefined;
    };
  }, [owner]);

  const load = useCallback(async (restart = false) => {
    if (!owner || (active.current && !restart)) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      const page = await loadNftPage(owner, restart ? undefined : index, controller.signal);
      if (!controller.signal.aborted) setIndex(page);
    } catch {
      if (!controller.signal.aborted) setError(restart ? "refresh" : "page");
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        setBusy(false);
      }
    }
  }, [owner, index, setIndex]);

  const first = enabled && !!owner && !index && !error;
  useEffect(() => {
    // A refresh on Tokens or DeFi must still invalidate cached NFT pages.
    // Defer the provider request until NFTs is visible.
    if (!enabled || !owner) return;
    const refreshed = lastRevision.current !== revision;
    lastRevision.current = revision;
    if (first || refreshed) void load(refreshed);
  }, [enabled, owner, first, load, revision]);

  return {
    loading: enabled && (first || busy),
    failed: enabled && !!error,
    incomplete: enabled && !!index?.incomplete,
    more: enabled && !!index?.nextCursor,
    load: () => load(error === "refresh"),
  };
}
