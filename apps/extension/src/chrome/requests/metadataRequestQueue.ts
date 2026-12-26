import { withStorageLock } from "../storageLock";

const MAX_PENDING_REQUESTS = 20;
const MAX_PENDING_REQUESTS_PER_ORIGIN = 5;

export function metadataRequestQueue<T extends { id: string; origin: string }>(
  storageKey: string,
  kind: "Chain" | "Asset",
) {
  const lockKey = `local:${storageKey}`;
  const noun = kind.toLowerCase();

  async function get(): Promise<T[]> {
    const result = await chrome.storage.local.get(storageKey);
    return result[storageKey] || [];
  }

  async function save(request: T): Promise<void> {
    await withStorageLock(lockKey, async () => {
      const requests = await get();
      if (requests.some((pending) => pending.id === request.id)) {
        throw new Error(`${kind} request already exists`);
      }
      if (requests.length >= MAX_PENDING_REQUESTS) {
        throw new Error(`Too many pending ${noun} requests`);
      }
      const siteCount = requests.filter((pending) => pending.origin === request.origin).length;
      if (siteCount >= MAX_PENDING_REQUESTS_PER_ORIGIN) {
        throw new Error(`This site has too many pending ${noun} requests`);
      }
      requests.push(request);
      await chrome.storage.local.set({ [storageKey]: requests });
    });
  }

  async function remove(id: string): Promise<void> {
    await withStorageLock(lockKey, async () => {
      const requests = await get();
      await chrome.storage.local.set({ [storageKey]: requests.filter((r) => r.id !== id) });
    });
  }

  return { get, save, remove };
}
