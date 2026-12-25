import assert from "node:assert/strict";
import test from "node:test";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";

test("encrypted seed recovery works with password and passwordless master, without publishing a tank account", async t => {
  const rpcUrl = "https://base.example";
  const harness = createChromeStorageHarness({
    sync: { activeAccountId: "a", autoLockTimeout: 60000, networksInfo: { Base: { chainId: 8453, rpcUrl } } },
    local: {
      accounts: [{ id: "a", type: "seedPhrase", seedGroupId: "s", derivationIndex: 0,
        address: "0x9858effd232b4033e47d90003d41ec34ecaeda94" }],
      seedGroups: [{ id: "s", accountCount: 1 }],
    },
  });
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; harness.restore(); });
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    assert.equal(new URL(String(url)).origin, rpcUrl);
    const { id, method, params } = JSON.parse(String(init?.body));
    calls++;
    assert.equal(method, "eth_call");
    assert.equal(params[0].data.slice(-40), "6564dc6dd4d02a0dd13be03e9c9afe4442a9762f");
    return Response.json({ jsonrpc: "2.0", id, result: "0x" + "0".repeat(64) });
  };
  const { gasTankSnapshot } = await import("../../src/chrome/gasTank/snapshot");
  const cache = await import("../../src/chrome/sessionCache");
  const vault = await import("../../src/chrome/mnemonicStorage");
  const crypto = await import("../../src/chrome/crypto");
  t.after(() => cache.clearInMemoryAuthCache());
  const password = "synthetic-master";
  await vault.storeMnemonic("s", "abandon ".repeat(11) + "about", { kind: "password", password });
  cache.setCachedPasswordType("agent");
  cache.setCachedPasswordDirect(password);
  await assert.rejects(gasTankSnapshot("a"));
  assert.equal(calls, 0);
  cache.setCachedPasswordType("master");
  const check = async () => {
    harness.clearObservations();
    assert.deepEqual(await gasTankSnapshot("a"), { success: true, balance: "0" });
    assert.deepEqual(harness.writes, []);
    assert.deepEqual(harness.runtimeMessages, []);
  };
  await check();
  cache.clearInMemoryAuthCache();
  const raw = crypto.generateVaultKey();
  const key = await crypto.importVaultKey(raw);
  const keyId = "test-key";
  harness.stores.local.mnemonicVault = await vault.prepareMnemonicKeyVault(
    password, key, keyId, await crypto.encryptVaultKey(raw, password),
  );
  cache.setCachedPasswordType("master");
  cache.setCachedMnemonicKey({ key, keyId });
  assert.equal(cache.getCachedPassword(), null);
  await check();
  assert.equal(calls, 2);
});

test("first top up creates one encrypted phrase across concurrent popups and leaves backup pending", async t => {
  const harness = createChromeStorageHarness({local:{accounts:[{id:"key",type:"privateKey"}],seedGroups:[]}});
  const cache = await import("../../src/chrome/sessionCache");
  const {selectTankSeed} = await import("../../src/chrome/gasTank/selection");
  const {resolveTank} = await import("../../src/chrome/gasTank/snapshot");
  t.after(() => { cache.clearInMemoryAuthCache(); harness.restore(); });
  cache.setCachedPasswordType("agent");
  cache.setCachedPasswordDirect("test-password");
  await assert.rejects(selectTankSeed({action:"create"}));
  cache.setCachedPasswordType("master");
  const [a,b] = await Promise.all([selectTankSeed({action:"create"}),selectTankSeed({action:"create"})]);
  assert.equal(a.id,b.id);
  const groups = harness.stores.local.seedGroups as any[];
  assert.equal(groups.length,1);
  assert.equal(groups[0].backupPending,true);
  assert.equal(groups[0].accountCount,0);
  assert.equal((await resolveTank("key")).group,a.id);
  assert.deepEqual(harness.stores.local.accounts,[{id:"key",type:"privateKey"}]);
  cache.setCachedPasswordType("agent");
  await assert.rejects(selectTankSeed({action:"select",seedGroupId:a.id}));
});
