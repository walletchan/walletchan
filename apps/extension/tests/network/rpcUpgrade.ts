import assert from "node:assert/strict";
import test from "node:test";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import { getStoredRpcUrl, normalizeNetworksInfo } from "../../src/lib/chains";
import { ensureNetworksInfo } from "../../src/chrome/network/networkMutations";

export function testRpcUpgrade(
  name: string, chainId: number, previousHost: string, replacement: string, hidden: boolean,
) {
  const oldName = "My " + name.replace("Ethereum ", "");
  const other = name === "Ethereum Sepolia" ? "Base" : "Ethereum";
  const otherUrl = `https://my-${other.toLowerCase()}.example/rpc`;
  const previous = `https://${previousHost}`;

  test(`old ${name} defaults upgrade on reads and persist once without changing other settings`, async (t) => {
    const harness = createChromeStorageHarness({ sync: {
      chainName: oldName,
      autoLockTimeout: 15,
      networksInfo: {
        [oldName]: { chainId, rpcUrl: previous + "/", hidden: false },
        [other]: { chainId: other === "Base" ? 8453 : 1, rpcUrl: otherUrl, hidden: true },
      },
    } });
    t.after(harness.restore);
    const state: Record<string, any> = harness.stores.sync;
    assert.equal(await getStoredRpcUrl(chainId), replacement, "background reads work before UI migration");
    assert.equal(harness.writes.length, 0);
    assert.equal((await ensureNetworksInfo()).success, true);
    assert.equal(state.networksInfo[name].rpcUrl, replacement);
    assert.equal(state.networksInfo[name].hidden, false);
    assert.equal(state.networksInfo[other].rpcUrl, otherUrl);
    assert.equal(state.networksInfo[other].hidden, true);
    assert.equal(state.chainName, name);
    assert.equal(state.autoLockTimeout, 15);
    assert.equal(harness.writes.length, 1);
    await ensureNetworksInfo();
    assert.equal(harness.writes.length, 1, "normalization is idempotent");
  });

  test(`custom ${name} endpoints and similarly named hosts are never replaced`, () => {
    for (const rpcUrl of ["http://127.0.0.1:8545", "https://custom.example/rpc", previous + "/custom", previous + "/?key=example", previous + ".example/rpc"]) {
      const normalized = normalizeNetworksInfo({ [name]: { chainId, rpcUrl, hidden: true } });
      assert.equal(normalized[name].rpcUrl, rpcUrl);
      assert.equal(normalized[name].hidden, true);
    }
  });

  test(`fresh ${name} settings use the replacement and preserve default visibility`, () => {
    const normalized = normalizeNetworksInfo(undefined);
    assert.equal(normalized[name].rpcUrl, replacement);
    assert.equal(normalized[name].hidden ?? false, hidden);
  });
}
