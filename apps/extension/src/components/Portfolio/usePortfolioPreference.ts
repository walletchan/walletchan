import { useCallback, useEffect, useState } from "react";

export function usePortfolioPreference(
  key: string,
  resolve: (value: unknown) => boolean,
) {
  const [value, updateValue] = useState(true);

  useEffect(() => {
    let active = true;
    chrome.storage.sync.get(key, (result) => {
      if (!active) return;
      updateValue(resolve(result[key]));
    });

    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== "sync") return;
      const change = changes[key];
      if (!change || !active) return;
      updateValue(resolve(change.newValue));
    };

    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  }, [key, resolve]);

  const setValue = useCallback((next: boolean) => {
    updateValue(next);
    chrome.storage.sync.set({ [key]: next });
  }, [key]);

  return [value, setValue] as const;
}
