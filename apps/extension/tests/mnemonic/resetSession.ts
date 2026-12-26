import type { createChromeStorageHarness } from "../helpers/chromeStorageHarness";

export function resetMnemonicStores(harness: ReturnType<typeof createChromeStorageHarness>) {
  for (const store of Object.values(harness.stores)) {
    for (const key of Object.keys(store)) delete store[key];
  }
  harness.stores.sync.autoLockTimeout = 60_000;
}

export function resetMnemonicSession(session: typeof import("../../src/chrome/sessionCache")) {
  session.clearInMemoryAuthCache();
  session.updateCachedAutoLockTimeout(60_000);
}
