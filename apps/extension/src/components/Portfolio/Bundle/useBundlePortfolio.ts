import { useEffect, useMemo, useRef, useState } from "react";
import { fetchPortfolio, type PortfolioResponse } from "@/chrome/portfolio/api";
import { appendPoint, updateBundles, type Bundle } from "@/chrome/portfolio/bundles";
import { getPortfolioHoldingsSnapshots } from "@/chrome/portfolio/holdingsCache";
import { getHiddenPortfolioTokenKeys } from "@/chrome/portfolio/hiddenTokens";
import { filterRetiredHoldings, finalizePortfolioTokens } from "@/chrome/portfolio/catalogTransforms";
import { useNetworks } from "@/contexts/NetworksContext";
import { holdingsCacheKey } from "../Holdings/cache";
import { useHoldingsChainKey } from "../Holdings/useHoldingsChainKey";
import { aggregateBundle } from "./model";
import { refreshMembers, type Progress, type BundleSession } from "./refresh";

export function useBundlePortfolio(bundle: Bundle, session: BundleSession) {
  const { networksInfo } = useNetworks();
  const chainKey = useHoldingsChainKey();
  const [attempt, setAttempt] = useState(0);
  const [historyError, setHistoryError] = useState(false);
  const [state, setState] = useState<Progress>({
    data: new Map(),
    pending: bundle.addresses.length,
    failed: [],
  });
  const previous = useRef(state.data);
  const members = bundle.addresses.join();
  const id = bundle.id;
  const model = useMemo(() => aggregateBundle(state.data), [state.data]);
  const refresh = () => setAttempt((n) => n + 1);

  useEffect(() => {
    if (!networksInfo) return;
    const controller = new AbortController();
    const { signal } = controller;
    const addresses = members.split(",");
    const keys = addresses.map((a) => holdingsCacheKey(a, chainKey));
    const load = async () => {
      const [store, hidden] = await Promise.all([
        getPortfolioHoldingsSnapshots(keys).catch(() => new Map()),
        getHiddenPortfolioTokenKeys(),
      ]);
      if (signal.aborted) return;
      const cached = new Map<string, PortfolioResponse>(previous.current);
      keys.forEach((key, i) => {
        const entry = store.get(key);
        if (entry && !cached.has(addresses[i])) cached.set(addresses[i], entry);
      });
      await refreshMembers(
        addresses,
        cached,
        session,
        signal,
        async (address) => {
          const result = await fetchPortfolio(address, signal);
          const holdings = filterRetiredHoldings(result.tokens, result, networksInfo);
          const { visibleTokens } = finalizePortfolioTokens(holdings.tokens, hidden, networksInfo);
          return { ...result, ...holdings, tokens: visibleTokens };
        },
        (progress) => {
          previous.current = progress.data;
          setState(progress);
        },
      );
    };
    void load().catch(() => {
      if (!signal.aborted) setState((old) => ({ ...old, failed: addresses, pending: 0 }));
    });
    return () => controller.abort();
  }, [members, session, chainKey, networksInfo, attempt]);

  useEffect(() => {
    if (state.pending || state.failed.length || !state.data.size) return;
    setHistoryError(false);
    void updateBundles((items) => appendPoint(items, id, members, model.total, Date.now())).catch(() =>
      setHistoryError(true),
    );
  }, [state, model.total, members, id]);

  useEffect(() => {
    if (state.pending) return;
    const next = Date.now() + 300_000;
    const check = () => {
      if (!document.hidden && Date.now() >= next) refresh();
    };
    const timer = window.setTimeout(check, 300_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [state]);
  return { model, ...state, refresh, historyError };
}
