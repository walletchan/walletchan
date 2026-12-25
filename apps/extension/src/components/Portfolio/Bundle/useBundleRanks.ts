import { useCallback, useEffect, useRef, useState } from "react";

type Access = { ranks: Record<string, number>; eligible: string[] };

export function useBundleRanks(addresses: string[], editing = false) {
  const members = addresses.join();
  const [result, setResult] = useState<{ members: string; access: Access | null }>();
  const latestCheck = useRef<symbol>();
  const check = useCallback(async () => {
    const request = Symbol();
    latestCheck.current = request;
    let access: Access | null = null;
    try {
      const response = await chrome.runtime.sendMessage({ type: "getBundleRanks", editing, addresses: members.split(",") });
      if (response?.success && response.data?.ranks && Array.isArray(response.data.eligible)) access = response.data;
    } catch {
      // A disconnected worker is an unknown tier, never a zero balance.
    }
    if (request !== latestCheck.current) return;
    setResult({ members, access });
  }, [members, editing]);
  useEffect(() => {
    if (!members) return;
    const timer = window.setTimeout(check, editing ? 300 : 0);
    const recheck = () => { if (!document.hidden) void check(); };
    // Revalidate in place, just like focus. Remounting the overview would
    // cancel its manual queue and treat untouched cached balances as fresh.
    const accountsChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && (changes.accounts || changes.safeAccounts)) void check();
    };
    if (!editing) chrome.storage.onChanged.addListener(accountsChanged);
    window.addEventListener("focus", recheck);
    return () => {
      window.clearTimeout(timer);
      latestCheck.current = undefined;
      if (!editing) chrome.storage.onChanged.removeListener(accountsChanged);
      window.removeEventListener("focus", recheck);
    };
  }, [check, members, editing]);

  // Stake submissions can return to a still-locked bundle before mining.
  useEffect(() => {
    const access = result?.access;
    if (editing || !access?.eligible.length || Object.keys(access.ranks).length) return;
    const timer = window.setInterval(() => { if (!document.hidden) void check(); }, 60_000);
    return () => window.clearInterval(timer);
  }, [check, editing, result]);
  return { access: result?.members === members ? result.access : undefined, check };
}
