import type { StorageRecord } from "./chromeStorageHarness";

export function selectShallowValues(
  storage: StorageRecord,
  keys?: string | string[] | StorageRecord | null,
): StorageRecord {
  if (keys == null) return { ...storage };
  if (typeof keys === "string") return { [keys]: storage[keys] };
  if (Array.isArray(keys)) {
    return Object.fromEntries(keys.map((key) => [key, storage[key]]));
  }
  return Object.fromEntries(
    Object.entries(keys).map(([key, fallback]) => [
      key,
      storage[key] ?? fallback,
    ]),
  );
}

export function selectClonedValues(
  storage: StorageRecord,
  keys?: string | string[] | StorageRecord | null,
): StorageRecord {
  if (keys == null) return structuredClone(storage);
  const entries =
    typeof keys === "string"
      ? [[keys, storage[keys]]]
      : Array.isArray(keys)
        ? keys.map((key) => [key, storage[key]])
        : Object.entries(keys).map(([key, fallback]) => [
            key,
            storage[key] ?? fallback,
          ]);
  return Object.fromEntries(structuredClone(entries));
}
