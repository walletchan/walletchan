import assert from "node:assert/strict";
import test from "node:test";
import { HDNodeWallet } from "ethers";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import { deriveGasTankAddress } from "../../src/chrome/gasTank/identity";
import { tankKey } from "../../src/chrome/gasTank/registry";

const phrase = "abandon ".repeat(11) + "about";
const group = "s";

test("every tank uses the exact hardened recovery index", () => {
  for (const index of [0, 1, 59, 0x7fffffff]) {
    const wallet = HDNodeWallet.fromPhrase(phrase, "", "m/44'/60'/1195463508'/1'/" + index + "'");
    assert.equal(deriveGasTankAddress(phrase, index), wallet.address);
  }
  for (const index of [-1, 1.1, NaN, 0x80000000]) assert.throws(() => deriveGasTankAddress(phrase, index));
});

test("same-seed tanks isolate selection, preferences, pending operations and recovery", async t => {
  const harness = createChromeStorageHarness({
    sync: { autoLockTimeout: 60000, networksInfo: { Base: { chainId: 8453, rpcUrl: "https://base.example" } } },
    local: { accounts: [{ id: "a", type: "privateKey", address: "0x" + "19".repeat(20) }], seedGroups: [{ id: group, accountCount: 0 }] },
  });
  const cache = await import("../../src/chrome/sessionCache");
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; cache.clearInMemoryAuthCache(); harness.restore(); });
  const { selectTankSeed } = await import("../../src/chrome/gasTank/selection");
  const { storeMnemonic } = await import("../../src/chrome/mnemonicStorage");
  const { resolveTank, assertTank, getGasTankBalance } = await import("../../src/chrome/gasTank/snapshot");
  const { refillSize } = await import("../../src/chrome/gasTank/refillPreference");
  const { tankBusy } = await import("../../src/chrome/gasTank/refillJournal");
  const { refillKey } = await import("../../src/chrome/gasTank/refillKey");
  const password = "synthetic";
  await storeMnemonic(group, phrase, { kind: "password", password });
  cache.setCachedPasswordType("master");
  cache.setCachedPasswordDirect(password);
  const act = (action: string, input = {}) => selectTankSeed({ action, seedGroupId: group, ...input });
  const zero = await resolveTank("a");
  const added = await Promise.all([act("add"), act("add", {name:"Trading"})]);
  assert.deepEqual(added.map(x => x.index).sort(), [1, 2]);
  await assert.rejects(assertTank(zero));
  await act("select", {index:1});
  const first = await resolveTank("a");
  assert.equal(first.address, deriveGasTankAddress(phrase, 1));
  await chrome.storage.session.set({[refillKey(first.address)]:{id:"pending"}});
  assert.equal(await tankBusy(first.address), true);
  assert.equal(await tankBusy(zero.address), false);
  await act("refill", {tankId:tankKey(first), amount:"2.50"});
  await act("rename", {index:1, name:" Personal "});
  assert.equal((await act("list")).tanks?.[1].name, "Personal");
  assert.equal(await refillSize(first), "2.50");
  await act("select", {index:0});
  assert.equal(await refillSize(), "0.50");
  await assert.rejects(act("refill", {tankId:tankKey(first),amount:"1.00"}));
  await assert.rejects(act("select", {index:5}));
  await assert.rejects(act("rename", {index:1,name:" "}));
  await assert.rejects(act("restore", {index:0x80000000}));
  const calls: string[] = [];
  const funded = deriveGasTankAddress(phrase, 6).slice(2).toLowerCase();
  globalThis.fetch = async (_, init) => {
    const {id, method, params} = JSON.parse(String(init?.body));
    if (method === "eth_chainId") return Response.json({jsonrpc:"2.0",id,result:"0x2105"});
    assert.equal(method,"eth_call");
    const address = params[0].data.slice(-40);
    calls.push(address);
    return Response.json({jsonrpc:"2.0",id,result:"0x"+(address===funded?"1":"0").padStart(64,"0")});
  };
  await assert.rejects(act("discover",{start:0,count:11}));
  await assert.rejects(act("discover",{start:0x7fffffff,count:2}));
  assert.equal(calls.length,0);
  assert.deepEqual((await act("discover",{start:4,count:3})).found,[6]);
  assert.equal(calls.length,3);
  assert.equal((await resolveTank("a")).index,0);
  await act("select",{index:6});
  assert.equal((await resolveTank("a")).address.slice(2).toLowerCase(),funded);
  await act("restore",{index:4});
  assert.equal((await act("add")).index,7);
  const displayId = tankKey({ group, index: 6 });
  assert.equal((await getGasTankBalance("a", false, displayId)).balance, "1");
  assert.equal(calls.at(-1), funded);
  assert.equal((await resolveTank("a")).index, 7);
  await assert.rejects(getGasTankBalance("a", false, tankKey({group,index:9})), /Seed changed/);
  await assert.rejects(getGasTankBalance("a", true, displayId), /permission required/);
  await act("restore",{index:0x7fffffff});
  assert.equal((await act("add")).index,3);
  cache.setCachedPasswordType("agent");
  for (const action of ["list","add","select","rename","discover","restore","refill"])
    await assert.rejects(act(action,{index:1,start:0,count:2}),/Master/);
  assert.equal(calls.length,4);
});

test("disjoint imports of one phrase share indexes and deleting the owner revokes access", async t => {
  const harness = createChromeStorageHarness({sync:{autoLockTimeout:60000}});
  const cache = await import("../../src/chrome/sessionCache");
  t.after(() => { cache.clearInMemoryAuthCache(); harness.restore(); });
  cache.setCachedPasswordType("master");
  cache.setCachedPasswordDirect("synthetic");
  const {addSeedPhraseGroup} = await import("../../src/chrome/mnemonic/accountHandlers");
  const {selectTankSeed} = await import("../../src/chrome/gasTank/selection");
  const {cleanupRemovedSeedAccount} = await import("../../src/chrome/accounts/seedRemoval");
  const {refillPermission,withQuoteSignal} = await import("../../src/chrome/gasTank/permissions");
  const add = async (index:number) => {
    const result = await addSeedPhraseGroup({mnemonic:phrase,indices:[index]});
    if (!result.success) throw Error(result.error);
    return result;
  };
  const first = await add(0), second = await add(1);
  const owner = first.group.id, alias = second.group.id;
  const accountId = second.account.id, address = second.account.address.toLowerCase();
  assert.notEqual(owner,alias);
  const list = () => selectTankSeed({action:"list"});
  const assign = (group:string,version:string|null) => selectTankSeed({
    action:"permissions",version,changes:[{accountId,address,tank:{group,index:0}}],
  });
  // An existing duplicate may already have an independently assigned member.
  await chrome.storage.local.set({gasTanks:{entries:[{group:alias,index:0,name:"Personal"}],
    grants:{[address]:{group:alias,index:0,revision:"old"}},active:{group:alias,index:0}}});
  await assert.rejects(refillPermission(accountId), /permission required/);
  const checked = await list();
  assert.deepEqual(checked.tanks?.map(t => t.group),[owner]);
  assert.equal(checked.active?.group,owner);
  assert.deepEqual(checked.grants,{});
  await assert.rejects(assign(alias,checked.version!), /Unknown Gas Tank/);
  await assert.rejects(selectTankSeed({action:"add",seedGroupId:alias}),/Seed changed/);
  await selectTankSeed({action:"add",seedGroupId:owner,name:"Travel"});
  const {version} = await assign(owner,checked.version!);
  const {revision} = await refillPermission(accountId);
  await withQuoteSignal(revision,async signal => {
    await cleanupRemovedSeedAccount(owner,{remainingAccounts:[second.account]});
    assert.ok(signal.aborted);
  });
  await assert.rejects(refillPermission(accountId), /permission required/);
  const after = await list();
  assert.notEqual(after.version,version);
  assert.deepEqual(after.tanks?.map(t => [t.group,t.index,t.name]),[[alias,0,"Personal"],[alias,1,"Travel"]]);
  assert.deepEqual(after.active,{group:alias,index:1});
  await assert.rejects(assign(alias,version!),/permissions changed/);
  await assign(alias,after.version!);
  assert.notEqual((await refillPermission(accountId)).revision,revision);
  await cleanupRemovedSeedAccount(alias,{remainingAccounts:[]});
  assert.deepEqual((await list()).tanks,[]);
  assert.deepEqual((await list()).grants,{});
});
