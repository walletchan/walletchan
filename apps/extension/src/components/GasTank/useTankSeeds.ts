import { useEffect, useRef, useState } from "react";
import { needsGroupCheck, tankGroups, activeTank, namedTanks, tankKey, type TankRegistry } from "@/chrome/gasTank/registry";
import { useSeedBackupState } from "../SeedBackup/useSeedBackupState";

export function useTankSeeds() {
  const { groups: allGroups, isLoading, error } = useSeedBackupState();
  const [registry, setRegistry] = useState<TankRegistry>();
  const verifying = !!registry && needsGroupCheck(allGroups, registry);
  const groups = !registry || verifying ? [] : tankGroups(allGroups, registry);
  const selected = registry && activeTank(groups, registry);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const busy = useRef(false);
  useEffect(() => {
    let current = true;
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local" || !changes.gasTanks) return;
      current = false;
      setRegistry(changes.gasTanks.newValue ?? { entries: [] });
    };
    chrome.storage.onChanged.addListener(changed);
    void chrome.storage.local.get("gasTanks").then(result => {
      if (current) setRegistry(result.gasTanks ?? { entries: [] });
    }).catch(() => { if (current) setFailure("Couldn’t load Gas Tank. Reopen the wallet."); });
    return () => { current = false; chrome.storage.onChanged.removeListener(changed); };
  }, []);
  const groupIds = JSON.stringify(allGroups.map(g => g.id));
  useEffect(() => {
    if (!verifying || isLoading) return;
    let current = true;
    void chrome.runtime.sendMessage({type:"gasTankSelection", action:"list"}).then(result => {
      if (!result?.success) throw Error();
    }).catch(() => { if (current) setFailure("Couldn’t check your Gas Tanks. Reopen the wallet."); });
    return () => { current = false; };
  }, [verifying, isLoading, groupIds]);
  async function update(input: Record<string, unknown>) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setFailure("");
    try {
      const result = await chrome.runtime.sendMessage({ type: "gasTankSelection", ...input });
      if (!result?.success) throw Error(result?.error || "Couldn’t set up Gas Tank. Try again.");
      return result;
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : "Couldn’t set up Gas Tank. Try again.");
    } finally { busy.current = false; setSaving(false); }
  }
  async function choose(seedGroupId?: string, index = 0) {
    const result = await update({action: seedGroupId ? "select" : "create", seedGroupId, index});
    if (result) return tankKey({group: result.id, index: result.index});
  }
  const tanks = namedTanks(groups, registry ?? {entries: []});
  return { groups, tanks, registry, update, clearError: () => setFailure(""), active: selected && tankKey(selected), activeGroup: selected?.group, index: selected?.index, loading: verifying || isLoading || !!error || !registry,
    error: error || failure, saving, choose };
}

export type TankState = ReturnType<typeof useTankSeeds>;
