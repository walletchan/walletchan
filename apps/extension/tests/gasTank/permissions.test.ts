import assert from "node:assert/strict";
import test from "node:test";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";

const alice = "0x1234567890abcdef1234567890abcdef12345678";
const bob = "0x76543210abcdef9876543210abcdef9876543210";
const personal = { group: "seed", index: 0 };
const trading = { group: "seed", index: 1 };

test("grants bind the wallet address, survive browsing and reject stale or partial edits", async t => {
  const harness = createChromeStorageHarness({local:{
    accounts:[{id:"a",type:"privateKey",address:alice}, {id:"alias",type:"seedPhrase",address:alice},
      {id:"b",type:"ledger",address:bob}, {id:"watch",type:"impersonator",address:alice}],
    seedGroups:[{id:"seed",accountCount:1}],
  }});
  const cache = await import("../../src/chrome/sessionCache");
  const {selectTankSeed: action} = await import("../../src/chrome/gasTank/selection");
  const {refillPermission, checkPermission} = await import("../../src/chrome/gasTank/permissions");
  const {resolveTank, assertTank} = await import("../../src/chrome/gasTank/snapshot");
  const {storeMnemonic} = await import("../../src/chrome/mnemonicStorage");
  const password = "synthetic";
  t.after(() => {cache.clearInMemoryAuthCache(); harness.restore();});
  await storeMnemonic("seed", "abandon ".repeat(11)+"about", {kind:"password",password});
  cache.setCachedPasswordType("master");
  cache.setCachedPasswordDirect(password);
  const edit = (version: unknown, ...changes: unknown[]) => action({action:"permissions",version,changes});
  const allow = {accountId:"a",address:"0x"+alice.slice(2).toUpperCase(),tank:personal};
  await action({action:"add",seedGroupId:"seed"});
  await assert.rejects(refillPermission("a"), /permission required/);
  await assert.rejects(edit(null,allow,{...allow,accountId:"b",address:bob,tank:{...trading,index:2}}));
  await assert.rejects(edit(null,allow,{...allow,address:alice}));
  await assert.rejects(edit(null,{...allow,address:bob}));
  await assert.rejects(edit(null,{...allow,accountId:"watch"}));
  await assert.rejects(refillPermission("a"));
  const saved = await edit(null,allow,{accountId:"b",address:bob,tank:trading});
  const first = await refillPermission("a",alice);
  assert.equal(first.index,0);
  assert.deepEqual(await refillPermission("alias"),first);
  await assert.rejects(refillPermission("a",bob));
  await assert.rejects(refillPermission("watch"));
  const tank = await resolveTank("a",undefined,first);
  assert.equal(tank.index,0);
  assert.equal((await resolveTank("a")).index,1);
  await action({action:"select",seedGroupId:"seed",index:0});
  await assertTank(tank);
  assert.equal((await refillPermission("b")).index,1);
  await assert.rejects(edit(null,{...allow,tank:null}), /permissions changed/);
  const moved = await edit(saved.version,{...allow,tank:trading});
  await assert.rejects(assertTank(tank), /permissions changed/);
  const revoked = await edit(moved.version,{...allow,tank:null});
  await assert.rejects(refillPermission("alias"));
  await edit(revoked.version,allow);
  await assert.rejects(checkPermission("a",first), /permissions changed/);
  await chrome.storage.local.set({seedGroups:[{id:"other",accountCount:1}]});
  await assert.rejects(refillPermission("a"),/permission required/);
  cache.setCachedPasswordType("agent");
  await assert.rejects(edit(null,allow),/Master access/);
});
