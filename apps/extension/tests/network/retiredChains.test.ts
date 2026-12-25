import assert from "node:assert/strict";
import test from "node:test";

import { ensureNetworksInfo } from "../../src/chrome/network/networkMutations";
import { handleSafeRpcRequest } from "../../src/chrome/network/safeRpcForwarding";
import { resolveProviderActiveChainId } from "../../src/chrome/provider/chainBoundary";
import { DEFAULT_NETWORKS } from "../../src/constants/chainRegistry";
import { getResolvedChainById, getStoredRpcUrl, normalizeNetworksInfo } from "../../src/lib/chains";
import type { NetworksInfo } from "../../src/types";

for (const [name, mainnet, testnet] of [["Abstract", 2741, 11124], ["Blast", 81457, 168587773]] as const)
test(`${name} built-ins retire on first read and persist once with a visible fallback`, async () => {
  const networksInfo: NetworksInfo = {
    [name]: { chainId: mainnet, rpcUrl: "https://old.example" },
    "Renamed testnet": { chainId: testnet, rpcUrl: "https://test.example", hidden: false },
    Ethereum: { chainId: 1, rpcUrl: "https://my-eth.example", hidden: true },
    Local: { chainId: 31337, rpcUrl: "http://localhost:8545", isCustom: true },
  };
  const state = { networksInfo, chainName: name };
  let writes = 0;
  const before = globalThis.chrome;
  globalThis.chrome = { storage: { sync: {
    get: async () => state,
    set: async (updates: Partial<typeof state>) => {
      writes++;
      Object.assign(state, updates);
    },
  } } } as unknown as typeof chrome;
  try {
    for (const chainId of [mainnet, testnet]) {
      assert.equal(getResolvedChainById(chainId, DEFAULT_NETWORKS), undefined);
      assert.equal(await getStoredRpcUrl(chainId), undefined);
    }
    assert.equal(resolveProviderActiveChainId(name, networksInfo), null);
    await assert.rejects(handleSafeRpcRequest("https://old.example", "eth_chainId", []), /not in allowed list/);
    assert.equal(writes, 0);
    assert.equal((await ensureNetworksInfo()).success, true);
    assert.equal(state.networksInfo[name], undefined);
    assert.equal(state.networksInfo["Renamed testnet"], undefined);
    assert.equal(state.chainName, "Arbitrum");
    assert.deepEqual(state.networksInfo.Ethereum, networksInfo.Ethereum);
    assert.equal(state.networksInfo.Local.rpcUrl, networksInfo.Local.rpcUrl);
    assert.equal((await ensureNetworksInfo()).success, true);
    assert.equal(writes, 1);
  } finally {
    globalThis.chrome = before;
  }
});

test("explicit custom networks survive a retired chain ID or name", () => {
  const normalized = normalizeNetworksInfo({
    BlastFork: { chainId: 81457, rpcUrl: "http://localhost:8546", isCustom: true },
    Fork: { chainId: 2741, rpcUrl: "http://localhost:8545", isCustom: true },
    Abstract: { chainId: 31337, rpcUrl: "https://custom.example", isCustom: true },
  });
  assert.equal(resolveProviderActiveChainId("BlastFork", normalized), 81457);
  assert.equal(normalized.Abstract.chainId, 31337);
  assert.equal(normalized.Fork.isCustom, true);
  assert.equal(resolveProviderActiveChainId("Fork", normalized), 2741);
  assert.equal(getResolvedChainById(2741, normalized)?.isSwapSupported, false);
});
