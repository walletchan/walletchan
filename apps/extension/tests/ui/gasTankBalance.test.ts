import { automaticFeeToken } from "../../src/components/FeePayment/model/automaticFeeToken";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { tankSeedId } from "../../src/constants/gasTank";

function renderHook(file: string, sendMessage: (message:any) => Promise<unknown>) {
  const slots:any[] = [];
  const listeners = new Set<Function>();
  let cursor=0;
  const hooks = {
    useContext: () => null,
    useState(initial:unknown) {
      const i=cursor++;
      if (!(i in slots)) slots[i]=initial;
      return [slots[i], (v:any)=>{slots[i]=typeof v==="function"?v(slots[i]):v;}];
    },
    useRef(initial:unknown) { return slots[cursor++] ??= {current:initial}; },
    useCallback(callback:Function) { return slots[cursor++] ??= callback; },
    useEffect(effect:Function,deps:unknown[]) {
      const i=cursor++, old=slots[i];
      if (!old || deps.some((dep,n)=>dep!==old.deps[n])) {
        old?.cleanup?.();
        slots[i]={deps,cleanup:effect()};
      }
    }
  };
  const exports:any={};
  const source=readFileSync(new URL("../../src/components/GasTank/"+file,import.meta.url),"utf8");
  const modules:Record<string,unknown> = {
    "@/chrome/gasTank/refillPreference": { refillSize: async () => "1.00" },
    "../model/automaticFeeToken": { automaticFeeToken },
    react: hooks, "react/jsx-runtime": {jsx:()=>null,jsxs:()=>null},
    "@/constants/gasTank": {canRefill:()=>true,maximumGasCost:()=>123n,refillCoverage:()=>undefined},
    "@/constants/chainRegistry": {MAINNET_CHAIN_REGISTRY:[]}, viem: {formatUnits:(raw: bigint)=>String(Number(raw)/1e6)},
  };
  vm.runInNewContext(ts.transpileModule(source,{fileName:file,compilerOptions:{
    jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }}).outputText,{
    window:{setTimeout:()=>0,clearTimeout:()=>{}}, exports, require:(name:string)=>modules[name] ?? {}, setTimeout:()=>0,clearTimeout:()=>{},
    chrome:{storage:{onChanged:{addListener:(fn:Function)=>listeners.add(fn),removeListener:(fn:Function)=>listeners.delete(fn)}},
      runtime:{sendMessage}}
  });
  return { render:()=>{cursor=0;return exports;}, reset:()=>{
    for (const slot of slots) slot?.cleanup?.();
    slots.length=0;
  }};
}

test("account switches reuse pending and completed tank reads, refresh uses the current account", async () => {
  const requests:string[] = [], replies:((result:unknown)=>void)[] = [];
  const hook=renderHook("useTankBalance.ts", ({accountId})=>{
    requests.push(accountId);
    return new Promise(resolve=>replies.push(resolve));
  });
  const render=(id:string)=>hook.render().useTankBalance(id,"first");
  const respond=async (balance:string)=>{replies.shift()!({success:true,balance});await Promise.resolve();};
  render("a"); render("b");
  await respond("123456");
  assert.equal(render("c").balance,123456n);
  assert.deepEqual(requests,["a"]);
  render("c").refreshBalance();
  render("c");
  assert.deepEqual(requests,["a","c"]);
  // The keyed tank component unmounts on a seed switch.
  hook.reset();
  render("c");
  await respond("1");
  assert.equal(render("c").balance,undefined);
  await respond("2");
  assert.equal(render("a").balance,2n);
  assert.deepEqual(requests,["a","c","c"]);
});

test("selection is independent of backup status and stale IDs fall back to a present group", () => {
  const groups=[{id:"a",backupPending:true},{id:"b"}] as any;
  assert.equal(tankSeedId([]),undefined);
  assert.equal(tankSeedId(groups),"a");
  assert.equal(tankSeedId(groups,"b"),"b");
  assert.equal(tankSeedId(groups,"removed"),"a");
});

test("only Gas Tank selection requests a quote and late replies cannot reselect it", async () => {
  const calls:string[] = [];
  const replies:((value:unknown)=>void)[] = [];
  const hook=renderHook("useRefillChoice.tsx", ({type})=>{
    calls.push(type);
    if (type==="getGasTankBalance") return Promise.resolve({success:true,balance:"1000000"});
    return new Promise(resolve=>replies.push(resolve));
  });
  const pending={id:"tx",accountId:"payer",tx:{chainId:8453,value:"0x0"}};
  const render=(payment="native",gas:object|null={})=>hook.render().useRefillChoice(pending,false,payment,gas);
  const respond=async (success:boolean)=>{
    replies.shift()!({success,quoteId:"fresh",expiresAt:Date.now()+60000,balance:"1",cost:"0.5",nativeBalance:"0",refillWei:"1"});
    await new Promise(resolve=>setImmediate(resolve));
  };
  await render().funding.loadBalance();
  assert.equal(render().funding.choice.isDisabled,false);
  render().funding.onSelect(false);
  await render("usdc").funding.loadBalance();
  assert.deepEqual(calls,["getGasTankBalance"]);
  render("usdc").funding.onSelect(true);
  assert.equal(render("native",null).blocked,true);
  assert.equal(calls.length,1);
  assert.equal(render().blocked,true);
  assert.deepEqual(calls,["getGasTankBalance","quoteGasTankRefill"]);
  render().funding.onSelect(false);
  render("usdc");
  await respond(true);
  assert.equal(render("usdc").quoteId,undefined);
  render("usdc").funding.onSelect(true);
  assert.equal(render().blocked,true);
  await respond(true);
  assert.equal(render().quoteId,"fresh");
  await render().funding.loadBalance();
  assert.equal(calls.length,3);
  hook.reset();
});

test("automatic tank skips dust and falls back on quote shortfall, manual tank stays selected", async () => {
  for (const mode of ["dust", "fees", "manual", "covered", "no-token"]) {
    const calls:string[] = [];
    const tank = renderHook("useRefillChoice.tsx", async ({type}) => {
      calls.push(type);
      if (type === "getGasTankBalance") return {success:true,balance:mode==="dust"?"999999":"1000000"};
      return {success:true,quoteId:"q",balance:"1",cost:mode==="covered"?"1":"1.027",
        nativeBalance:"0",refillWei:"1",expiresAt:Date.now()+60000};
    });
    const fees = renderHook("../FeePayment/hooks/useFeePaymentOptions.ts", async (_, reply?:Function) => {
      reply!({success:true,options:mode==="no-token"?[]:[{id:"usdc",available:true,balance:"10"}]});
    });
    const render = () => {
      const {funding} = tank.render().useRefillChoice({id:"t",accountId:"a",tx:{chainId:8453}},false,"native",{});
      const options = fees.render().useFeePaymentOptions({txId:"t",chainId:8453,value:"native",
        funding,nativeInsufficient:true,disabled:false,onChange:(id:string)=>calls.push(id)});
      return {funding,options};
    };
    const first = render();
    if (mode==="manual") {
      first.options.markManualSelection();
      first.funding.onSelect(true);
    }
    await new Promise(resolve=>setImmediate(resolve));
    render();
    render();
    await new Promise(resolve=>setImmediate(resolve));
    render();
    const {funding} = render();
    assert.deepEqual(calls, ["getGasTankBalance", ...(mode==="dust"?[]:["quoteGasTankRefill"]),
      ...(["fees","dust"].includes(mode)?["usdc"]:[])], mode);
    if (mode==="manual" || mode==="no-token") {
      assert.equal(funding.choice.isSelected,true);
      assert.match(funding.choice.unavailable.reason,/Insufficient balance/);
    }
    tank.reset();
    fees.reset();
  }
});

test("zero native funds start one quote before the tank read completes; selection reuses it", async () => {
  const calls: string[] = [];
  let finish!: (value: unknown) => void;
  const tank = renderHook("useRefillChoice.tsx", async ({type, automatic, forReview}) => {
    calls.push(type);
    if (type === "getGasTankBalance") {
      assert.equal(forReview, true);
      return new Promise(resolve => { finish = resolve; });
    }
    assert.equal(automatic, true);
    return {success:true,quoteId:"early",balance:"2",cost:"1.01",nativeBalance:"0",
      refillWei:"1",expiresAt:Date.now()+60000};
  });
  const fees = renderHook("../FeePayment/hooks/useFeePaymentOptions.ts", async (_, reply?:Function) => {
    reply!({success:true,options:[{id:"usdc",available:true,balance:"10"}]});
  });
  const render = () => {
    const result = tank.render().useRefillChoice({id:"t",accountId:"a",tx:{chainId:8453}},false,"native",{});
    fees.render().useFeePaymentOptions({txId:"t",chainId:8453,value:"native",funding:result.funding,
      nativeZero:true,nativeInsufficient:true,disabled:false,onChange:()=>assert.fail("unexpected ERC-20")});
    return result;
  };
  render();
  assert.equal(render().quoteId, undefined);
  assert.deepEqual(calls, ["getGasTankBalance","quoteGasTankRefill"]);
  finish({success:true,balance:"2000000"});
  await new Promise(resolve=>setImmediate(resolve));
  render();
  render();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(render().quoteId, "early");
  assert.equal(calls.length, 2);
  fees.reset();
  tank.reset();
});
