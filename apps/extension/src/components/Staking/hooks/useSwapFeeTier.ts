import { useEffect, useState } from "react";
import { feeTier } from "../model/feeTier";
import { cachedShares, nextRankRefresh, readShares } from "./rankBalance";

export function useSwapFeeTier(owner: string) {
  const [result, setResult] = useState(() => ({ owner, balance: cachedShares(owner) }));
  useEffect(() => {
    if (!owner) return;
    let timer: number;
    let active = true;
    const refresh = async () => {
      if (document.hidden) return;
      const balance = await readShares(owner);
      if (!active) return;
      setResult({ owner, balance });
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, balance === null ? 30_000 : nextRankRefresh(owner));
    };
    void refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [owner]);
  return feeTier(result.owner === owner ? result.balance : null);
}
