import { useEffect, useMemo, useRef, useState } from "react";
import { BUNDLE_TTL, readBundleBalances, saveBundleBalance } from "@/chrome/portfolio/bundleCache";
import { fetchPortfolio, type DecodedPortfolioResponse } from "@/chrome/portfolio/api";
import { appendPoint, updateBundles, type Bundle } from "@/chrome/portfolio/bundles";
import { getPortfolioHoldingsSnapshots } from "@/chrome/portfolio/holdingsCache";
import { getHiddenPortfolioTokenKeys } from "@/chrome/portfolio/hiddenTokens";
import { filterRetiredHoldings, finalizePortfolioTokens } from "@/chrome/portfolio/catalogTransforms";
import { useNetworks } from "@/contexts/NetworksContext";
import { holdingsCacheKey } from "../Holdings/cache";
import { useHoldingsChainKey } from "../Holdings/useHoldingsChainKey";
import { aggregateBundle } from "./model";
import { bundleBalance, rankMembers, refreshMembers, type Progress, type BundleSession, type RefreshAttempt } from "./refresh";

export function useBundlePortfolio(bundle: Bundle, session: BundleSession, attempt: RefreshAttempt, refresh: (force?: RefreshAttempt["force"]) => void) {
  const { networksInfo } = useNetworks();
  const chainKey = useHoldingsChainKey();
  const [historyError, setHistoryError] = useState(false);
  const [lastComplete, setLastComplete] = useState<number>();
  const [state, setState] = useState<Progress>({
    data: new Map(),
    subtotal: 0,
    pending: bundle.addresses.length,
    failed: [],
  });
  const previous = useRef(state.data);
  // A storage update should only affect the next pass, never restart this one.
  const order = useRef(bundle.refreshOrder);
  useEffect(() => { order.current = bundle.refreshOrder; }, [bundle.refreshOrder]);
  const members = bundle.addresses.join();
  const id = bundle.id;
  const model = useMemo(() => aggregateBundle(state.data), [state.data]);

  useEffect(() => {
    if (!networksInfo) return;
    const controller = new AbortController();
    const { signal } = controller;
    const addresses = members.split(",");
    const keys = addresses.map((a) => holdingsCacheKey(a, chainKey));
    const load = async () => {
      const [store, hidden, balances] = await Promise.all([
        getPortfolioHoldingsSnapshots(keys).catch(() => new Map()),
        getHiddenPortfolioTokenKeys(),
        readBundleBalances(addresses).catch(() => new Map<string, never>()),
      ]);
      if (signal.aborted) return;
      const visible = (result: DecodedPortfolioResponse) => {
        const holdings = filterRetiredHoldings(result.tokens, result, networksInfo);
        const { visibleTokens } = finalizePortfolioTokens(holdings.tokens, hidden, networksInfo);
        return { ...result, ...holdings, tokens: visibleTokens };
      };
      for (const [address, entry] of balances) {
        session.recent.set(address, { data: visible(entry.data), timestamp: entry.timestamp });
      }
      const cached = new Map(previous.current);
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
          const result = await fetchPortfolio(address, signal, { forceRefresh: attempt.force !== false });
          await saveBundleBalance(address, result, signal).catch(() => {});
          return visible(result);
        },
        (progress) => {
          previous.current = progress.data;
          setState(progress);
        },
        undefined,
        attempt.force,
        order.current,
      );
    };
    void load().catch(() => {
      if (!signal.aborted) setState((old) => ({ ...old, failed: addresses, pending: 0 }));
    });
    return () => controller.abort();
  }, [members, session, chainKey, networksInfo, attempt]);

  useEffect(() => {
    if (state.pending || state.failed.length) return;
    // A manual refresh can finish before the next hourly history point is due.
    setLastComplete(model.total);
    const ranking = rankMembers(members.split(","), state.data);
    order.current = ranking;
    if (!state.refreshed) return;
    setHistoryError(false);
    void updateBundles((items) => appendPoint(items, id, members, model.total, Date.now(), ranking)).catch(() =>
      setHistoryError(true),
    );
  }, [state, model.total, members, id]);

  useEffect(() => {
    if (state.pending) return;
    const next = state.failed.length || !state.fetchedAt
      ? Date.now() + 300_000
      : state.fetchedAt + BUNDLE_TTL;
    const check = () => {
      if (!document.hidden && Date.now() >= next) refresh(state.failed.length ? state.failed : false);
    };
    const timer = window.setTimeout(check, Math.max(0, next - Date.now()));
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [state, refresh]);
  const snapshot = lastComplete ?? bundle.history.at(-1)?.totalValueUsd;
  const balance = bundleBalance(state, model.total, snapshot);
  return { model, ...state, balance, historyError };
}
