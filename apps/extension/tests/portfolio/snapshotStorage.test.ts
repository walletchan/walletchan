import assert from "node:assert/strict";
import test from "node:test";
import { recentChartSnapshots } from "../../src/chrome/portfolio/snapshotHistory";
import {
  getSnapshots,
  recordSnapshot,
} from "../../src/chrome/portfolio/snapshotStorage";

test("portfolio snapshot V2 ignores and removes sentinel-era history", async (t) => {
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  const address = "0x00000000000000000000000000000000000000aa";
  const values: Record<string, unknown> = {
    portfolioSnapshots: {
      [address]: [{ timestamp: Date.now(), totalValueUsd: 4.24e69 }],
    },
  };

  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: {
      storage: {
        local: {
          async get(key: string) {
            return { [key]: values[key] };
          },
          async set(update: Record<string, unknown>) {
            Object.assign(values, update);
          },
          async remove(key: string) {
            delete values[key];
          },
        },
      },
    },
  });
  t.after(() => {
    if (originalChrome) Object.defineProperty(globalThis, "chrome", originalChrome);
    else Reflect.deleteProperty(globalThis, "chrome");
  });

  assert.deepEqual(await getSnapshots(address), []);
  assert.equal(values.portfolioSnapshots, undefined);

  assert.equal(await recordSnapshot(address, 42, { force: true }), true);
  assert.equal(await recordSnapshot(address, 43), false);
  const snapshots = await getSnapshots(address);
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].totalValueUsd, 42);
  assert.equal(typeof snapshots[0].timestamp, "number");
  assert.equal(await recordSnapshot(address, -302.04, { force: true }), true);
  assert.equal((await getSnapshots(address)).at(-1)?.totalValueUsd, -302.04);
  assert.equal(await recordSnapshot(address, NaN, { force: true }), false);
});

test("compaction preserves old UTC closes without widening the home chart", async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  const day = 86_400_000;
  const today = Math.floor(Date.now() / day) * day;
  const address = "0xabc";
  const store = { [address]: [401, 20, 20, 20, 19, 7, 7].map((age, i) => ({
    timestamp: today - age * day + i * 3600000,
    totalValueUsd: i,
  })) };
  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: { storage: { local: {
      get: async () => ({ portfolioSnapshotsV2: store }),
      set: async () => {},
      remove: async () => {},
    } } },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "chrome", original);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  await recordSnapshot(address, 7);
  const history = await getSnapshots(address);
  assert.deepEqual(history.map(s => s.totalValueUsd), [1, 3, 4, 5, 6, 7]);
  assert.deepEqual(recentChartSnapshots(history).map(s => s.totalValueUsd), [5, 6, 7]);
});
