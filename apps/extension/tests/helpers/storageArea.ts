import type { StorageRecord } from "./chromeStorageHarness";

export function selectStorageValues(
  storage: StorageRecord,
  keys?: string | string[] | StorageRecord | null,
): StorageRecord {
  if (keys == null) return structuredClone(storage);
  if (typeof keys === "string") return { [keys]: structuredClone(storage[keys]) };
  if (Array.isArray(keys)) {
    return Object.fromEntries(keys.map((key) => [key, structuredClone(storage[key])]));
  }
  return Object.fromEntries(
    Object.entries(keys).map(([key, fallback]) => [
      key,
      structuredClone(storage[key] ?? fallback),
    ]),
  );
}

export function storageArea(storage: StorageRecord) {
  return {
    async get(keys?: string | string[] | StorageRecord | null) {
      return selectStorageValues(storage, keys);
    },
    async set(values: StorageRecord) {
      Object.assign(storage, structuredClone(values));
    },
    async remove(keys: string | string[]) {
      for (const key of Array.isArray(keys) ? keys : [keys]) delete storage[key];
    },
    async clear() {
      for (const key of Object.keys(storage)) delete storage[key];
    },
  };
}
