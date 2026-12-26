import assert from "node:assert/strict";
import test from "node:test";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";

import { ensureNetworksInfo } from "../../src/chrome/network/networkMutations";

test("v3.19 Tempo settings migrate atomically without touching unrelated sync state", async () => {
  const syncState: Record<string, unknown> = {
    chainName: "My Tempo",
    autoLockTimeout: 15,
    networksInfo: {
      "My Tempo": {
        chainId: 4217,
        rpcUrl: "https://tempo.drpc.org",
        explorer: "https://explorer.tempo.fi",
        hidden: true,
        isCustom: true,
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      },
    },
  };
  const harness = createChromeStorageHarness({ sync: syncState });

  try {
    const result = await ensureNetworksInfo();

    assert.equal(result.success, true);
    assert.equal(harness.writes.length, 1);
    const update = harness.writes[0].value as Record<string, unknown>;
    assert.equal(update.chainName, "Tempo");
    assert.deepEqual(
      (update.networksInfo as Record<string, unknown>).Tempo,
      {
        chainId: 4217,
        rpcUrl: "https://tempo.drpc.org",
        explorer: "https://explorer.tempo.fi",
        hidden: true,
      },
    );
    assert.equal("My Tempo" in (update.networksInfo as object), false);
    assert.equal(harness.stores.sync.autoLockTimeout, 15);
  } finally {
    harness.restore();
  }
});
