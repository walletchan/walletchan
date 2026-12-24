import { useEffect, useRef, useState } from "react";
import { useScreenEntered } from "@/components/ScreenTransition";
import type { StakingMode, StakingState } from "../types";
import { rememberShares } from "./rankBalance";

const refreshMs = 5_000;

export function useStakingState(owner: string, mode: StakingMode, previewAmount: bigint | null, paused: boolean) {
  const entered = useScreenEntered();
  const [state, setState] = useState<StakingState | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const nextSnapshot = useRef(0);

  useEffect(() => {
    if (!entered || !owner || paused) return;
    let timer: number;
    let generation = 0;
    function refresh() {
      window.clearTimeout(timer);
      const id = ++generation;
      if (document.hidden) return;
      const remaining = nextSnapshot.current - Date.now();
      const previewOnly = remaining > 0;
      if (previewOnly && !previewAmount) {
        timer = window.setTimeout(refresh, remaining);
        return;
      }
      chrome.runtime.sendMessage({
        type: "getWchanStakingState", owner, previewOnly,
        previewMode: mode, previewAmount: previewAmount?.toString(),
      }, response => {
        const failure = chrome.runtime.lastError;
        if (generation !== id) return;
        const data = response?.data;
        if (failure || !response?.success || !data) {
          setError(response?.error || "Could not load staking balances");
        } else {
          const output = data.previewAmount ? BigInt(data.previewAmount) : null;
          if (previewOnly) {
            setState(current => current && { ...current, previewAmount: output });
          } else {
            const stakedBalance = BigInt(data.stakedBalance);
            rememberShares(owner, stakedBalance);
            nextSnapshot.current = Date.now() + refreshMs;
            setState({
              wchanBalance: BigInt(data.wchanBalance), stakedBalance,
              allowance: BigInt(data.allowance), penaltyBps: BigInt(data.penaltyBps),
              lastDepositTimestamp: BigInt(data.lastDepositTimestamp),
              earnedWeth: BigInt(data.earnedWeth), previewAmount: output,
            });
          }
          setError("");
        }
        setLoading(false);
        timer = window.setTimeout(refresh, previewOnly ? Math.max(0, nextSnapshot.current - Date.now()) : refreshMs);
      });
    }
    function onVisibility() {
      if (!document.hidden) nextSnapshot.current = 0;
      refresh();
    }
    setState(current => current?.previewAmount != null ? { ...current, previewAmount: null } : current);
    timer = window.setTimeout(refresh, previewAmount ? 250 : 0);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      ++generation;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [entered, owner, mode, previewAmount, paused]);

  return { state, error, loading };
}
