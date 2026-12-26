import assert from "node:assert/strict";
import test from "node:test";
import { getStoredRpcUrl } from "../../src/lib/chains";
import { testRpcUpgrade } from "./rpcUpgrade";

const replacement = "https://mainnet.base.org";
testRpcUpgrade("Base", 8453, "base.drpc.org", replacement, false);

test("hidden Base keeps its default or custom RPC for vault reads", async t => {
  const before = globalThis.chrome;
  t.after(() => { globalThis.chrome = before; });
  for (const rpcUrl of [replacement, "https://custom.example/rpc"]) {
    const networksInfo = { Base: { chainId: 8453, hidden: true, rpcUrl } };
    globalThis.chrome = { storage: { sync: { get: async () => ({ networksInfo }) } } } as unknown as typeof chrome;
    assert.equal(await getStoredRpcUrl(8453), rpcUrl);
  }
});
