import { useEffect, useState } from "react";

const key = "chartSwapSuggestions";

export function useChartSuggestions() {
  const [enabled, setEnabled] = useState<boolean>();
  useEffect(() => {
    let changed = false;
    const update = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "sync" || !changes[key]) return;
      changed = true;
      setEnabled(changes[key].newValue !== false);
    };
    chrome.storage.onChanged.addListener(update);
    void chrome.storage.sync.get(key).then(data => {
      if (!changed) setEnabled(data[key] !== false);
    }).catch(() => {});
    return () => {
      changed = true;
      chrome.storage.onChanged.removeListener(update);
    };
  }, []);
  return { enabled, toggle: () => chrome.storage.sync.set({ [key]: !enabled }) };
}
