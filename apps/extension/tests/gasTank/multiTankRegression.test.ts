import assert from "node:assert/strict";
import test, {type TestContext} from "node:test";
import {createChromeStorageHarness} from "../helpers/chromeStorageHarness";
import {deriveGasTankAddress} from "../../src/chrome/gasTank/identity";

const phrase = "abandon ".repeat(11) + "about";
const other = "test ".repeat(11)+"junk";

async function setup(t:TestContext) {
  const harness = createChromeStorageHarness({sync:{autoLockTimeout:60000,
    networksInfo:{Base:{chainId:8453,rpcUrl:"https://base.example"}}}});
  Object.assign(chrome.runtime,{sendMessage:async()=>({})});
  const cache = await import("../../src/chrome/sessionCache");
  const fetch = globalThis.fetch;
  globalThis.fetch = async () => { throw Error("Unexpected network request"); };
  t.after(()=>{globalThis.fetch=fetch; cache.clearInMemoryAuthCache(); harness.restore();});
  cache.setCachedPasswordType("master");
  cache.setCachedPasswordDirect("synthetic");
  const {addSeedPhraseGroup} = await import("../../src/chrome/mnemonic/accountHandlers");
  const {selectTankSeed:act} = await import("../../src/chrome/gasTank/selection");
  const {refillPermission} = await import("../../src/chrome/gasTank/permissions");
  const {handleRemoveAccount:remove} = await import("../../src/chrome/transactions/accountMutations");
  const add = async (mnemonic:string,index=0) => {
    const result = await addSeedPhraseGroup({mnemonic,indices:[index]});
    if (!result.success) throw Error(result.error);
    return result;
  };
  const registry = () => harness.stores.local.gasTanks as import("../../src/chrome/gasTank/registry").TankRegistry;
  const grant = (account:{id:string;address:string},group:string) => act({action:"permissions",
    version:registry().permissionVersion ?? null,changes:[{accountId:account.id,address:account.address,tank:{group,index:0}}]});
  return {act,add,remove,registry,grant,refillPermission,harness};
}

test("seed import verifies aliases immediately, preserves other grants and pins names",async t=>{
  const {act,add,remove,registry,grant,refillPermission} = await setup(t);
  const a = await add(phrase);
  const seedGroupId = a.group.id;
  await grant(a.account,seedGroupId);
  const previous = await refillPermission(a.account.id);
  const b = await add(other);
  assert.equal((await refillPermission(a.account.id)).revision,previous.revision);
  const name = () => registry().entries.find(e=>e.group===b.group.id)?.name;
  assert.equal(name(),"Gas Tank 2");
  await act({action:"rename",seedGroupId,index:0,name:"Personal"});
  await assert.rejects(act({action:"rename",seedGroupId,index:0,name:" gas  tank 2 "}),/Duplicate/);
  await act({action:"restore",seedGroupId,index:7,name:"Trading"});
  assert.equal(name(),"Gas Tank 2");
  const alias = await add(phrase,1);
  assert.equal(registry().aliases?.[alias.group.id],seedGroupId);
  assert.equal((await remove(a.account.id)).success,true);
  assert.ok(registry().entries.some(e=>e.group===alias.group.id && e.index===7 && e.name==="Trading"));
  assert.equal(name(),"Gas Tank 2");
  await grant(b.account,alias.group.id);
  assert.equal((await remove(b.account.id)).success,true);
  assert.equal(registry().grants?.[b.account.address.toLowerCase()],undefined);
});

test("only the final eligible signer removal cancels its grant",async t=>{
  const {add,remove,registry,grant,refillPermission,harness} = await setup(t);
  const a = await add(phrase);
  const address="0x"+"ab".repeat(20);
  const ledger={id:"hw",type:"ledger",address,deviceId:"d",hdPath:"m/44'/60'/0'/0/0",hdIndex:0};
  const accounts=[...harness.stores.local.accounts as unknown[],{id:"watch",type:"impersonator",address}];
  await chrome.storage.local.set({accounts:[...accounts,ledger,{id:"pk",type:"privateKey",address}]});
  await grant(ledger,a.group.id);
  const version=registry().permissionVersion;
  assert.equal((await remove("pk")).success,true);
  assert.equal(registry().permissionVersion,version);
  const {withQuoteSignal}=await import("../../src/chrome/gasTank/permissions");
  await withQuoteSignal((await refillPermission("hw")).revision,async signal=>{
    assert.equal((await remove("hw")).success,true);
    assert.equal(signal.aborted,true);
  });
  assert.notEqual(registry().permissionVersion,version);
  await chrome.storage.local.set({accounts:[...accounts,ledger]});
  await assert.rejects(refillPermission("hw"),/permission required/);
});

test("imported tank creation recovers funded and spent candidates before allocating",async t=>{
  const {add,act,registry}=await setup(t);
  const {group} = await add(phrase);
  const addresses=[1,2,3].map(i=>deriveGasTankAddress(phrase,i).toLowerCase());
  globalThis.fetch=async (_,init)=>{
    const {method,id,params}=JSON.parse(String(init?.body));
    const reply=(result:string)=>Response.json({id,jsonrpc:"2.0",result});
    if(method==="eth_chainId") return reply("0x2105");
    if(method==="eth_getTransactionCount") return reply(params[0].toLowerCase()===addresses[1]?"0x1":"0x0");
    assert.equal(method,"eth_call");
    return reply("0x"+(params[0].data.endsWith(addresses[0].slice(2))?"1":"0").padStart(64,"0"));
  };
  const create=()=>act({action:"add",seedGroupId:group.id,name:"New"});
  assert.equal((await create()).success,false);
  assert.equal((await create()).success,false);
  assert.equal((await create()).index,3);
  assert.equal(registry().entries.find(t=>t.name==="New")?.index,3);
});

test("expiry releases only unsent reservations while settlement stays tracked",async t=>{
  const {harness}=await setup(t);
  const {senderBusy}=await import("../../src/chrome/gasTank/refillJournal");
  const sender="0x"+"aa".repeat(20);
  const entry={reservation:{sender,chainId:1,first:3,last:4},approvalExpiresAt:Date.now()-1};
  for(const step of ["submitted","broadcasting"]){
    harness.stores.local.gasTankObservations={test:{...entry,step}};
    assert.equal(await senderBusy(sender,1),step==="broadcasting");
    assert.equal(await senderBusy(sender,10),false);
  }
});
