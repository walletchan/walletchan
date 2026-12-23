import { useEffect, useState } from "react";
import { useThemedToast } from "@/hooks/useThemedToast";
import { readNetworkPins, toggleNetworkPin } from "./model";

const key = "pinnedNetworkIds";
const empty: number[] = [];

async function loadPins() {
  return readNetworkPins((await chrome.storage.local.get(key))[key]);
}

/** null until the initial read settles, so defaults never race the saved order. */
export function usePinnedNetworkIds(enabled: boolean) {
  const [ids, setIds] = useState<number[] | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let acceptInitial = true;
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local" || !changes[key]) return;
      acceptInitial = false;
      setIds(readNetworkPins(changes[key].newValue));
    };
    chrome.storage.onChanged.addListener(onChange);
    void loadPins().then(value => {
      if (acceptInitial) setIds(value);
    }).catch(() => {
      if (acceptInitial) setIds(empty);
    });
    return () => {
      acceptInitial = false;
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, [enabled]);

  return enabled ? ids : empty;
}

export function useNetworkPins(enabled: boolean) {
  const pinnedIds = usePinnedNetworkIds(enabled) ?? empty;
  const toast = useThemedToast();

  async function togglePin(chainId: number) {
    try {
      // Serialize edits across the popup and side panel. The change event
      // updates every open picker, including the one that initiated the edit.
      await navigator.locks.request(key, async () => {
        const next = toggleNetworkPin(await loadPins(), chainId);
        await chrome.storage.local.set({ [key]: next });
      });
    } catch {
      toast({ status: "error", title: "Couldn’t save network pins" });
    }
  }

  return { pinnedIds, togglePin };
}
