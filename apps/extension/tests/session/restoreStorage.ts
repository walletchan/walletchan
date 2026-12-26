import { selectShallowValues } from "../helpers/storageSelectors";
import type { StorageRecord } from "../helpers/chromeStorageHarness";

export function installRestoreStorage({
  autoLockTimeout = 0, cloneWrites = true, onDisable,
}: { autoLockTimeout?: number; cloneWrites?: boolean; onDisable?: () => Promise<void> } = {}) {
  const local: StorageRecord = {};
  const sync: StorageRecord = { autoLockTimeout };
  const session: StorageRecord = {};

  const storageArea = (storage: StorageRecord, gateSet = false) => ({
    get(
      keys?: string | string[] | StorageRecord | null,
      callback?: (values: StorageRecord) => void,
    ) {
      const values = selectShallowValues(storage, keys);
      if (callback) {
        callback(values);
        return;
      }
      return Promise.resolve(values);
    },
    async set(values: StorageRecord) {
      if (gateSet && onDisable && values.autoLockTimeout === 0) {
        await onDisable();
      }
      Object.assign(storage, cloneWrites ? structuredClone(values) : values);
    },
    async remove(keys: string | string[]) {
      for (const key of Array.isArray(keys) ? keys : [keys]) delete storage[key];
    },
    async clear() {
      for (const key of Object.keys(storage)) delete storage[key];
    },
  });

  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: {
      storage: {
        local: storageArea(local),
        sync: storageArea(sync, true),
        session: storageArea(session),
      },
      runtime: { lastError: undefined },
    },
  });

  return { local, sync, session };
}
