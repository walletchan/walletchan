import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import assert from "node:assert/strict";
import test from "node:test";

test("one origin cannot monopolize metadata and connection prompt queues", async () => {
  const harness = createChromeStorageHarness();

  try {
    const dapp = await import("../../src/chrome/requests/dappPermissionStorage");
    const addChain = await import("../../src/chrome/requests/pendingAddChainStorage");
    const watchAsset = await import("../../src/chrome/requests/pendingWatchAssetStorage");
    const now = Date.now();

    await dapp.savePendingDappConnectionRequest({
      id: "connect-1",
      origin: "https://flood.example",
      hostname: "flood.example",
      timestamp: now,
    });
    await assert.rejects(
      dapp.savePendingDappConnectionRequest({
        id: "connect-2",
        origin: "https://flood.example",
        hostname: "flood.example",
        timestamp: now,
      }),
      /already has a pending connection request/i,
    );
    await dapp.savePendingDappConnectionRequest({
      id: "connect-other",
      origin: "https://other.example",
      hostname: "other.example",
      timestamp: now,
    });

    for (let index = 0; index < 5; index += 1) {
      await addChain.savePendingAddChainRequest({
        id: `chain-${index}`,
        chainId: 10_000 + index,
        origin: "https://flood.example",
        favicon: null,
        timestamp: now,
      });
    }
    await assert.rejects(
      addChain.savePendingAddChainRequest({
        id: "chain-overflow",
        chainId: 20_000,
        origin: "https://flood.example",
        favicon: null,
        timestamp: now,
      }),
      /this site has too many pending chain requests/i,
    );
    await addChain.savePendingAddChainRequest({
      id: "chain-other",
      chainId: 20_001,
      origin: "https://other.example",
      favicon: null,
      timestamp: now,
    });

    const saveAsset = (id: string, address: string, origin = "https://flood.example") =>
      watchAsset.savePendingWatchAssetRequest({
        id,
        asset: { address, symbol: "TOK", decimals: 18 },
        chainId: 8453,
        origin,
        favicon: null,
        timestamp: now,
      });
    for (let index = 0; index < 5; index += 1) {
      await saveAsset(`asset-${index}`, `0x${index.toString(16).padStart(40, "0")}`);
    }
    await assert.rejects(
      saveAsset("asset-overflow", `0x${"f".repeat(40)}`),
      /this site has too many pending asset requests/i,
    );
    await saveAsset("asset-other", `0x${"e".repeat(40)}`, "https://other.example");

    assert.equal((await dapp.getPendingDappConnectionRequests()).length, 2);
    assert.equal((await addChain.getPendingAddChainRequests()).length, 6);
    assert.equal((await watchAsset.getPendingWatchAssetRequests()).length, 6);
  } finally {
    harness.restore();
  }
});
