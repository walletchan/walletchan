import assert from "node:assert/strict";
import test from "node:test";
import { getAddress } from "viem";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { encodeAbiParameters, padHex, toEventSelector, hashStruct, hashTypedData, keccak256, parseTransaction, recoverTransactionAddress, recoverTypedDataAddress, toHex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import { orderTypes } from "../../src/chrome/gasTank/relayTypes";
import sample from "./relayQuote.json";

const phrase = "abandon ".repeat(11)+"about";
const owner = mnemonicToAccount(phrase);
const tank = mnemonicToAccount(phrase, {path:"m/44'/60'/1195463508'/1'/1'"}).address;
const selected = {group:"s",index:1};
const destination = "0x"+"12".repeat(32);
const source = "0x"+"34".repeat(32);
const rpc = "https://arbitrum.example";

function freshQuote(wei: string, tank: string) {
  const q = JSON.parse(JSON.stringify(sample)
    .replaceAll(getAddress(sample.details.sender), tank)
    .replaceAll(getAddress(sample.details.recipient), owner.address)
    .replaceAll(sample.details.sender,tank.toLowerCase())
    .replaceAll(sample.details.sender.slice(2),tank.slice(2).toLowerCase())
    .replaceAll(sample.details.recipient,owner.address.toLowerCase())
    .replaceAll(sample.details.currencyOut.amount,wei));
  const now = Math.floor(Date.now()/1000);
  const v = q.protocol.v2;
  v.orderData.output.deadline = now+86400;
  for (const refund of v.orderData.inputs[0].refunds) refund.deadline = now+86400;
  const orderId = hashStruct({types:orderTypes,primaryType:"Order",data:v.orderData});
  const a = q.steps[0].data.sign;
  a.value.calls[0].callData = a.value.calls[0].callData.replace(v.orderId.slice(2),orderId.slice(2));
  v.orderId = orderId;
  a.value.funding[0].validBefore = now+600;
  const b = q.steps[1].data.sign;
  b.value.validBefore = now+600;
  b.value.nonce = hashTypedData({...a,message:a.value});
  return q;
}

test("confirmed refill survives a disconnected popup, resumes status and broadcasts only the original call",async t=>{
  const {register}=await import("node:module");
  register(new URL("./walletKitFixture.mjs",import.meta.url));
  const pending = { id:"refill-test", accountId:"a", accountAddress:owner.address, accountType:"seedPhrase",
    tx:{from:owner.address,chainId:42161,to:"0x171A14aE53BADb20198DC390c7F944decA5Ff294",value:"0x0",data:"0xabcdef01"},
    trustedInternal:true, origin:"WalletChan", chainName:"Arbitrum", favicon:null, timestamp:Date.now() };
  const harness = createChromeStorageHarness({
    sync:{activeAccountId:"a",autoLockTimeout:300000,networksInfo:{
      Base:{chainId:8453,rpcUrl:"https://base.example"},Arbitrum:{chainId:42161,rpcUrl:rpc}}},
    local:{gasTanks:{active:selected,entries:[selected]},accounts:[{id:"a",type:"seedPhrase",seedGroupId:"s",derivationIndex:0,address:owner.address}],
      seedGroups:[{id:"s",accountCount:1}],pendingTxRequests:[pending]},
  });
  Object.assign(globalThis,{indexedDB:new IDBFactory(),IDBKeyRange});
  let alarm="";
  Object.assign(chrome,{alarms:{create: async (key:string)=>{alarm=key;},clear:async()=>true},
    action:{setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{}},
    notifications:{create:(id:string,_o:unknown,done:(s:string)=>void)=>done(id)}});
  Object.assign(chrome.runtime,{getURL:(p:string)=>"chrome-extension://test/"+p});
  const original = globalThis.fetch;
  process.once("beforeExit",()=>{globalThis.fetch=original;harness.restore();});
  const {quoteRefill,validateOriginal}=await import("../../src/chrome/gasTank/refillReview");
  const {recoverRefill}=await import("../../src/chrome/gasTank/refillJob");
  const {handleConfirmTransactionAsyncPK:confirm}=await import("../../src/chrome/transactions/localConfirmation");
  const {getTxById,addTxToHistory}=await import("../../src/chrome/txHistoryStorage");
  const {processingTxIds}=await import("../../src/chrome/transactions/runtime");
  const cache=await import("../../src/chrome/sessionCache");
  const {storeMnemonic}=await import("../../src/chrome/mnemonicStorage");
  const urls=await import("../../src/constants/externalUrls");
  const password="synthetic";
  await storeMnemonic("s",phrase,{kind:"password",password});
  const {terminateActiveAuthSession} = await import("../../src/chrome/auth/sessionTermination");
  const {clearManualLockRestorationBlock} = await import("../../src/chrome/authTransition");
  function unlock() {
    clearManualLockRestorationBlock();
    cache.setCachedPasswordType("master");cache.setCachedPasswordDirect(password);
    cache.setCachedVault([{id:"a",privateKey:toHex(owner.getHdKey().privateKey!)}]);
  }
  unlock();
  t.after(()=>cache.clearInMemoryAuthCache());
  const {EIP_7702_DEFAULT_DELEGATE:delegate}=await import("../../src/constants/chainRegistry");
  let delegationOutage=false, failedReads=0;
  let nativeBatch: "changed" | "stable" | undefined;
  let ownerReads = 0, capabilityReads = 0;
  let sequential=false, nonceDrift=false, revertFirst=false, nextDraft:unknown;
  let autoFill=false, disconnectOnFunding=false;
  let permitUsed=false, expireAfterApproval=false;
  const now=Date.now;
  t.after(()=>{Date.now=now;});
  let destinationNetwork = "0xa4b1";
  let finalNonceFailures = 0;
  let staleBalance = false, staleNonce = false, rpcDown = false;
  let beforeRefill=1n, spend=0n, nativeRefund=false, noRefundHash=false;
  let tokenRefund = false, wrongRefund = false;
  let quote:any, funded=false, checks=0, refund=0n;
  let bridgeWaitStarted = 0, bridgePolls = 0;
  const refundHash="0x"+"56".repeat(32);
  const reads: string[] = [];
  const outputs: string[] = [];
  let refusals: number[] = [];
  let onQuote: ((signal: AbortSignal) => Promise<void>) | undefined;
  const permits:string[]=[], signed:any[]=[], unknown:string[]=[];
  globalThis.fetch=async(url,init)=>{
    const u = new URL(String(url));
    if(String(url).startsWith(urls.COINGECKO_MARKETS_API)) return Response.json([{id:"ethereum",current_price:1582.28}]);
    if(String(url)===urls.GAS_TANK_QUOTE_URL) {
      const body=JSON.parse(String(init?.body));
      assert.equal(body.user,tank);assert.equal(body.recipient,owner.address);
      outputs.push(body.amount);
      await onQuote?.(init!.signal!);
      const status = refusals.shift();
      if (status) return Response.json({errorCode:"AMOUNT_TOO_LOW"}, {status});
      quote=freshQuote(body.amount,tank);
      return Response.json(quote);
    }
    if(u.origin===urls.RELAY_API_BASE){
      if(init?.method==="POST"){
        const typed=quote.steps[permits.length].data.sign;
        const address=await recoverTypedDataAddress({...typed,message:typed.value,signature:u.searchParams.get("signature")});
        assert.equal(address,tank);
        permits.push(JSON.parse(String(init.body)).kind);
        if(autoFill && permits.length===2) {
          const job = harness.stores.session[alarm] as any;
          assert.equal(job.signedCalls.length, job.gas.legs?.length ?? 1);
          await terminateActiveAuthSession();
          assert.equal(cache.getPrivateKeyFromCache("a"),null);
          funded=true;
          if(nextDraft) await chrome.storage.local.set({crossDappBatch:nextDraft});
          if(disconnectOnFunding) await chrome.storage.local.set({walletConnectPendingRequests:{}});
        }
        return Response.json({steps:[]});
      }
      checks++;
      if (bridgeWaitStarted) {
        // No UI or alarm callback drives this bridge. One transient failure
        // followed by a fill beyond the old ten-second polling window.
        if (++bridgePolls === 1) throw Error("Temporary Relay outage");
        if (now() - bridgeWaitStarted < 11000) return Response.json({status:"pending"});
      }
      if(noRefundHash) return Response.json({status:"refund",inTxHashes:[source],txHashes:[]});
      if(refund) return Response.json({status:"refund",inTxHashes:[source],txHashes:[refundHash]});
      if(!funded) throw Error("Offline during polling");
      return Response.json({status:"success",inTxHashes:[source],txHashes:[destination]});
    }
    if(![rpc,"https://base.example"].includes(u.origin)) throw Error("Blocked external enrichment");
    const {method,params,id}=JSON.parse(String(init?.body));
    const reply=(result:unknown)=>Response.json({jsonrpc:"2.0",id,result});
    reads.push(method);
    if (u.origin===rpc && method==="eth_getBalance" && params[1]==="latest") {
      if (rpcDown) return new Response("Service unavailable",{status:503});
      if (staleBalance) return reply("0x0");
    }
    if (u.origin===rpc && method==="eth_getTransactionCount" && finalNonceFailures &&
        (harness.stores.session[alarm] as any)?.step==="broadcasting") {
      if (--finalNonceFailures) return new Response("Unavailable",{status:503});
      return reply("0x3");
    }
    if (u.origin===rpc && staleNonce && method==="eth_getTransactionCount") return reply("0x3");
    switch(method){
      case "eth_chainId":return reply(u.origin===rpc?destinationNetwork:"0x2105");
      case "eth_getTransactionByHash":return reply({hash:params[0],blockHash:source,from:tank,to:owner.address,value:toHex(BigInt(quote.details.currencyOut.amount))});
      case "eth_getBalance":return reply(funded?toHex(BigInt(quote.details.currencyOut.amount)-spend):toHex(beforeRefill));
      case "eth_getTransactionCount":return reply(sequential && signed.length ? (nonceDrift ? "0x6" : "0x5") : "0x4");
      case "eth_getCode":
        if (delegationOutage && funded && params[0].toLowerCase()===owner.address.toLowerCase()) {
          failedReads++;
          return Response.json({jsonrpc:"2.0",id,error:{code:-32602,message:"Unavailable"}});
        }
        if (nativeBatch && params[0].toLowerCase() === owner.address.toLowerCase()) {
          ownerReads++;
          return reply(nativeBatch === "changed" && ownerReads > 1 ? "0x" : "0xef0100" + delegate.slice(2));
        }
        return reply(params[0].toLowerCase()===delegate.toLowerCase()?"0x6000":"0x");
      case "eth_getStorageAt":return reply(toHex(0n,{size:32}));
      case "eth_getBlockByNumber":return reply({timestamp:toHex(Math.floor(Date.now()/1000)),baseFeePerGas:"0x1",number:"0x100",transactions:[]});
      case "eth_call":
        if (nativeBatch && params[0].to?.toLowerCase() === delegate.toLowerCase()) {
          capabilityReads++;
          return reply(toHex(1n,{size:32}));
        }
        if (params[2] && u.origin===rpc && !sequential)
          return Response.json({jsonrpc:"2.0",id,error:{code:-32602,message:"state overrides unsupported"}});
        if(params[1]==="0x100" && u.origin!==rpc) return reply(toHex(permitUsed?1n:0n,{size:32}));
        if(sequential && u.origin===rpc && params[0].to?.toLowerCase()===owner.address.toLowerCase())
          return reply(encodeAbiParameters([{type:"bool"},{type:"uint256[]"}],[true,[24000n,68000n]]));
        return reply(u.origin===rpc?"0x":toHex(2000000n,{size:32}));
      case "eth_getTransactionReceipt":
        if(params[0]===refundHash && tokenRefund) return reply(u.origin !== rpc ? null :
          {status:"0x1",transactionHash:refundHash,blockHash:source,logs:[{
            address:"0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
            topics:[toEventSelector("Transfer(address,address,uint256)"),padHex(quote.steps[1].data.sign.value.to),
              padHex(wrongRefund ? tank : owner.address)],data:toHex(refund,{size:32})}]});
        if(params[0]===refundHash && nativeRefund) return reply(u.origin===rpc ?
          {status:"0x1",transactionHash:refundHash,blockHash:source,logs:[]} : null);
        if(params[0]===refundHash) return reply({status:"0x1",transactionHash:refundHash,logs:[{
          address:quote.details.currencyIn.currency.address,topics:[toEventSelector("Transfer(address,address,uint256)"),
            padHex(quote.steps[1].data.sign.value.to),padHex(tank)],data:toHex(refund,{size:32})}]});
        if(params[0]===source) return reply({status:"0x1",transactionHash:source,logs:[{
          address:quote.details.currencyIn.currency.address,topics:[toEventSelector("Transfer(address,address,uint256)"),
            padHex(tank),padHex(quote.steps[1].data.sign.value.to)],data:toHex(531371n,{size:32})}]});
        return reply({status:revertFirst && signed.length && params[0]===keccak256(signed[0])?"0x0":"0x1",transactionHash:params[0],blockHash:source,logs:[],blockNumber:"0x100",gasUsed:"0x20",effectiveGasPrice:"0x1"});
      case "eth_fillTransaction":return Response.json({jsonrpc:"2.0",id,error:{code:-32601,message:"unsupported"}});
      case "eth_sendRawTransactionSync":
      case "eth_sendRawTransaction": {
        const active = harness.stores.session[alarm] as any;
        if (active?.step === "broadcasting") {
          assert.equal(active.signedCalls, undefined);
          assert.equal(cache.getPrivateKeyFromCache("a"), null);
          assert.ok(!JSON.stringify(harness.stores.local).includes(params[0]));
        }
        if(expireAfterApproval) Date.now=()=>now()+60000;
        signed.push(params[0]);return reply(method.endsWith("Sync")?{status:revertFirst?"0x0":"0x1",transactionHash:keccak256(params[0]),logs:[],gasUsed:"0x20",effectiveGasPrice:"0x1",blockNumber:"0x100"}:keccak256(params[0]));
      }
      case "eth_blockNumber":return reply("0x100");
      default:unknown.push(method);throw Error(method);
    }
  };
  const {getGasTankBalance} = await import("../../src/chrome/gasTank/snapshot");
  const {estimateBalance} = await import("../../src/chrome/gas/reviewBalance");
  const {getGasClient} = await import("../../src/chrome/gas/client");
  const client = await getGasClient(42161);
  assert.ok(client);
  const { saveRefillSize } = await import("./preferences");
  const { refillSize } = await import("../../src/chrome/gasTank/refillPreference");
  await saveRefillSize("0.25");
  const { selectTankSeed } = await import("../../src/chrome/gasTank/selection");
  const setAccess = async (tank: typeof selected | null) => {
    const {version} = await selectTankSeed({action:"list"});
    return selectTankSeed({action:"permissions",version,changes:[{accountId:"a",address:owner.address,tank}]});
  };
  await assert.rejects(getGasTankBalance("a",true),/permission required/);
  await assert.rejects(quoteRefill(pending.id),/permission required/);
  await assert.rejects(quoteRefill(pending.id,undefined,"1",true),/permission required/);
  assert.equal(outputs.length,0);
  await setAccess(selected);
  await selectTankSeed({action:"select",seedGroupId:"s",index:0});
  assert.equal((await getGasTankBalance("a",true)).minimum,"0.25");
  await selectTankSeed({action:"select",seedGroupId:"s",index:1});
  await saveRefillSize("0.50");
  await selectTankSeed({action:"select",seedGroupId:"s",index:0});
  const stale = await quoteRefill(pending.id);
  assert.ok("quoteId" in stale);
  await setAccess(null);
  await setAccess(selected);
  const {consumeRefill} = await import("../../src/chrome/gasTank/refillReview");
  await assert.rejects(consumeRefill(stale.quoteId!,pending as never),/permissions changed/);
  assert.equal(outputs.splice(0).length,1);
  onQuote = async signal => {
    await setAccess(null);
    assert.ok(signal.aborted);
  };
  refusals = [422];
  await assert.rejects(quoteRefill(pending.id));
  assert.equal(outputs.splice(0).length,1,"revocation blocks the larger retry");
  await setAccess(selected);
  await assert.rejects(quoteRefill(pending.id));
  assert.equal(outputs.splice(0).length,1,"late success cannot mint a quote");
  onQuote = undefined;
  await setAccess(selected);
  await selectTankSeed({action:"select",seedGroupId:"s",index:1});
  await saveRefillSize("0.25");
  refusals = [429];
  await assert.rejects(quoteRefill(pending.id), /Relay busy/);
  assert.equal(outputs.splice(0).length, 1);
  refusals = [422,422,422];
  await assert.rejects(quoteRefill(pending.id), /Refill too small/);
  assert.equal(outputs.splice(0).length, 3);
  await saveRefillSize("2.00");
  refusals = [422];
  await assert.rejects(quoteRefill(pending.id), /Refill balance too low/);
  assert.equal(outputs.splice(0).length, 1);
  await saveRefillSize("0.25");
  refusals = [422];
  await Promise.all([getGasTankBalance("a"), estimateBalance(client,42161,owner.address)]);
  reads.length = 0;
  let q=await quoteRefill(pending.id, undefined, "2000000000000");
  assert.equal(outputs.length, 2);
  assert.ok(BigInt(outputs[1]) > BigInt(outputs[0]));
  assert.equal(await refillSize(), "0.25");
  assert.equal(permits.length, 0);
  assert.deepEqual(reads, [], "a warm cross-chain quote needs no destination RPC reads");
  assert.ok("quoteId" in q);
  assert.equal(q.usd, "0.50");
  assert.equal(q.enlarged, true);
  assert.equal(q.refillWei, outputs[1]);
  const gas={gasLimit:"100000",maxFeePerGas:"20000000",maxPriorityFeePerGas:"1000000"};
  const submit=()=>confirm(pending.id,"",undefined,"transfer",gas,false,"native",undefined,4,q.quoteId);
  assert.equal(q.nativeBalance,"1");
  destinationNetwork = "0x2105";
  await assert.rejects(validateOriginal(pending,gas,4,BigInt(q.refillWei),false), /Network changed/);
  assert.equal(permits.length, 0);
  destinationNetwork = "0xa4b1";
  reads.length = 0;
  beforeRefill=0n; // A smaller balance still covers this request with the quoted refill.
  const set = chrome.storage.local.set;
  chrome.storage.local.set = (async (values: Record<string,unknown>) => {
    if (Array.isArray(values.pendingTxRequests) && !values.pendingTxRequests.length) throw Error("Queue write failed");
    return set.call(chrome.storage.local,values);
  }) as typeof set;
  try { assert.equal((await submit()).success,false); }
  finally { chrome.storage.local.set = set; }
  assert.equal((harness.stores.local.pendingTxRequests as any[])[0].id,pending.id);
  assert.ok(!await getTxById(pending.id));
  assert.equal(harness.stores.session[alarm],undefined);
  assert.deepEqual(harness.stores.local.gasTankObservations,{});
  assert.equal(permits.length,0);
  refusals=[422];
  q=await quoteRefill(pending.id, undefined, "2000000000000");
  const result = await submit(); assert.equal(result.success,true, JSON.stringify({result,unknown}));
  await setAccess(null); // Already approved. Removing permission cannot redirect or cancel it.
  await saveRefillSize("0.50");
  assert.ok(reads.includes("eth_chainId"), "confirmation checks the live network");
  assert.ok(reads.includes("eth_getBalance"), "confirmation must refresh native funds");
  assert.ok(reads.includes("eth_call"), "confirmation must refresh USDC");
  assert.equal((await submit()).success,false);
  for(let i=0;i<300&&processingTxIds.has(pending.id);i++) await new Promise(r=>setTimeout(r,20));
  assert.deepEqual(permits,["multicall-authorization","eip3009"]);
  assert.equal(checks,1);
  assert.equal(signed.length,0);
  assert.equal((await getTxById(pending.id))?.gasTank?.stage,"refilling");
  assert.ok(!JSON.stringify(harness.stores.session).includes("signature"));
  const { tankHistory } = await import("../../src/chrome/gasTank/activity");
  const { resolveTank } = await import("../../src/chrome/gasTank/snapshot");
  const viewedRows = async () => (await tankHistory(await resolveTank("a"))).rows;
  assert.equal((await viewedRows()).find(item => item.id === pending.id)?.status, "pending");
  await selectTankSeed({action:"select",seedGroupId:"s",index:0});
  assert.deepEqual(await viewedRows(), []);
  await selectTankSeed({action:"select",seedGroupId:"s",index:1});
  assert.deepEqual((await viewedRows()).map(item => item.id), [pending.id]);
  const checkpoint=structuredClone(harness.stores.session[alarm]) as any;
  assert.equal(checkpoint.step,"submitted");
  const durable = structuredClone(harness.stores.local.gasTankObservations) as any;
  assert.equal(durable[alarm].id,pending.id);
  const {checkpoint: reserve} = await import("../../src/chrome/gasTank/refillJournal");
  const range = {sender:owner.address.toLowerCase(),chainId:42161,first:4,last:4};
  assert.deepEqual(durable[alarm].reservation,range);
  const otherJob = {...durable[alarm],id:"another-tank",tank:mnemonicToAccount(phrase,{path:"m/44'/60'/1195463508'/1'/0'"}).address};
  await setAccess({group:"s",index:0});
  const second = {...pending,id:"second-request",timestamp:Date.now()};
  await chrome.storage.local.set({pendingTxRequests:[second]});
  const requests = outputs.length;
  assert.deepEqual(await quoteRefill(second.id,undefined,"2000000000000"),{success:false,pending:true});
  assert.equal(outputs.length,requests);
  assert.equal(permits.length,2);
  assert.equal((harness.stores.local.pendingTxRequests as any[])[0].id,second.id);
  assert.ok(!await getTxById(second.id));
  assert.deepEqual(harness.stores.session[alarm],checkpoint);
  await chrome.storage.local.set({pendingTxRequests:[]});
  await assert.rejects(reserve(otherJob),/nonce reserved/);
  await assert.rejects(reserve({...otherJob,reservation:{...range,first:3,last:5}}),/nonce reserved/);
  assert.deepEqual(harness.stores.local.gasTankObservations,durable);
  for (const reservation of [{...range,chainId:1},{...range,first:5,last:6},{...range,sender:tank.toLowerCase()}]) {
    await reserve({...otherJob,reservation});
    await reserve({...otherJob,reservation},true);
  }
  await setAccess(null);
  assert.doesNotMatch(JSON.stringify(durable),/signature|rpcUrl|abcdef01|privateKey|pendingTx/);
  const {clearTxHistory,clearTxHistoryForAddresses}=await import("../../src/chrome/txHistoryStorage");
  await clearTxHistoryForAddresses([owner.address]);
  await clearTxHistory();
  assert.ok(await getTxById(pending.id));
  funded=true;
  spend=1n;
  await chrome.storage.session.set({sessionId:"expired-session"});
  await chrome.storage.sync.set({activeAccountId:"b"});
  await terminateActiveAuthSession();
  assert.equal(harness.stores.session.sessionId,undefined);
  assert.ok(harness.stores.session[alarm]);
  assert.equal(checkpoint.signedCalls.length,1);
  assert.ok(!JSON.stringify(harness.stores.local).includes(checkpoint.signedCalls[0]));
  const {resumeRefills}=await import("../../src/chrome/background/lifecycle/refillRecovery");
  const recreated:string[]=[];
  const wake={getAll:async()=>[],create:async(name:string)=>{recreated.push(name);}} as unknown as typeof chrome.alarms;
  assert.equal(checkpoint.tankSeedId, "s");
  await chrome.storage.local.set({seedGroups:[{id:"s",accountCount:1},{id:"other",accountCount:0}],gasTanks:{active:{group:"other",index:0},entries:[]}});
  staleBalance=true;
  await resumeRefills(wake);
  assert.deepEqual(recreated,[alarm]);
  for(let i=0;i<1000 && !(await getTxById(pending.id))?.gasTank?.destinationTxHash;i++) await new Promise(r=>setTimeout(r,10));
  assert.equal((await getTxById(pending.id))?.gasTank?.destinationTxHash,destination);
  const deliveredChecks=checks;
  for(const failure of ["nonce","rpc"]) {
    staleBalance=false;
    staleNonce=failure==="nonce";
    rpcDown=failure==="rpc";
    await recoverRefill(alarm);
    assert.equal((await getTxById(pending.id))?.status,"processing",failure);
    assert.equal((harness.stores.session[alarm] as any)?.expiresAt,checkpoint.expiresAt);
    assert.equal(signed.length,0);
    assert.equal(checks,deliveredChecks);
  }
  rpcDown=false;
  finalNonceFailures=3; // exhaust the transport retry, then return a lagging pending nonce
  for(let i=0;i<800 && harness.stores.session[alarm];i++) await new Promise(r=>setTimeout(r,20));
  assert.equal(signed.length,1,JSON.stringify({unknown,stage:(await getTxById(pending.id))?.gasTank?.stage}));
  assert.equal(await recoverTransactionAddress({serializedTransaction:signed[0]}),owner.address);
  assert.equal(finalNonceFailures,0);
  assert.equal(signed[0],checkpoint.signedCalls[0]);
  unlock();
  assert.equal((harness.stores.local.gasTanks as any).active.group,"other");
  await chrome.storage.local.set({seedGroups:[{id:"s",accountCount:1}],gasTanks:{active:selected,entries:[selected]}});
  await setAccess(selected);
  await chrome.storage.sync.set({activeAccountId:"a"});
  assert.equal((await viewedRows()).find(item => item.id === pending.id)?.status, "success");
  const tx=parseTransaction(signed[0]);
  assert.equal(tx.data,pending.tx.data);assert.equal(getAddress(tx.to!),pending.tx.to);assert.equal(tx.nonce,4);
  assert.equal(tx.chainId,42161);assert.equal(tx.gas,100000n);
  spend=0n;
  const row=await getTxById(pending.id);
  assert.equal(row?.gasTank?.destinationTxHash,destination);
  assert.equal(row?.tx.nonce,4);
  assert.deepEqual(harness.stores.local.gasTankObservations,{});
  assert.equal(row?.txHash,keccak256(signed[0]));
  await recoverRefill(alarm);
  assert.equal(signed.length,1);assert.equal(permits.length,2);
  assert.equal((harness.stores.local["txResult:"+pending.id] as any).result.txHash,keccak256(signed[0]));

  const {refillStatus}=await import("../../src/components/Activity/refillStatus");
  for(const mode of ["expired","nonce","fee","rpc","ambiguous","prepared","missing","tampered","recipient","extra","seedRemoved"]){
    const job=structuredClone(checkpoint);
    job.pending.id="recovery-"+mode;
    if(mode==="expired") job.expiresAt=Date.now()-1;
    if(mode==="nonce") job.nonce=9;
    if(mode==="missing") delete job.signedCalls;
    if(mode==="tampered") job.signedCalls[0]="0x02ffff";
    if(mode==="recipient") job.pending.tx.to=tank;
    if(mode==="extra") job.signedCalls.push(job.signedCalls[0]);
    if(mode==="seedRemoved") job.tankSeedId="gone";
    if(mode==="fee") job.gas.maxFeePerGas="1000000";
    if(mode==="rpc") job.rpcUrl="https://changed.example";
    if(mode==="ambiguous") job.step="broadcasting";
    if(mode==="prepared") {
      job.step="prepared";
      await chrome.storage.local.set({pendingTxRequests:[job.pending]});
    }
    await addTxToHistory({id:job.pending.id,tx:{...pending.tx,nonce:checkpoint.nonce},chainId:42161,chainName:"Arbitrum",origin:"WalletChan",
      status:"processing",createdAt:Date.now(),favicon:null,gasTank:job.meta});
    await chrome.storage.local.set({gasTankObservations:{[alarm]:{...durable[alarm],id:job.pending.id,step:job.step}}});
    await chrome.storage.session.set({[alarm]:job});
    await recoverRefill(alarm);
    const recovered=await getTxById(job.pending.id);
    assert.equal(recovered?.status,"failed",mode);
    if(mode==="prepared") assert.deepEqual(harness.stores.local.pendingTxRequests,[]);
    if(mode==="expired") {
      assert.equal(refillStatus(recovered!)?.label,"Transaction expired");
      assert.equal(recovered?.gasTank?.expired,true);
    }
    if(mode==="nonce" || mode==="fee" || mode==="rpc") {
      assert.match(recovered?.error ?? "",mode==="nonce" ? /nonce changed/ : mode==="fee" ? /gas fee/ : /RPC changed/);
      assert.equal(refillStatus(recovered!)?.label,"Not sent");
      assert.equal(recovered?.gasTank?.expired,false);
    }
    if(mode==="expired" || mode==="nonce") {
      assert.equal(recovered?.gasTank?.stage,"paused");
      assert.equal(recovered?.gasTank?.destinationTxHash,destination);
    }
    if(mode==="ambiguous") assert.equal(recovered?.broadcastUncertain,true);
    assert.equal(signed.length,1);
    assert.equal(permits.length,2);
    assert.equal(harness.stores.session[alarm],undefined);
  }

  // Only the receipt journal survives a browser restart.
  const detachedId = "after-restart";
  await addTxToHistory({id:detachedId,tx:pending.tx,chainId:42161,chainName:"Arbitrum",origin:"WalletChan",
    status:"processing",createdAt:Date.now(),favicon:null,gasTank:checkpoint.meta});
  durable[alarm].id = detachedId;
  await chrome.storage.local.set({gasTankObservations:durable});
  const {tankBusy}=await import("../../src/chrome/gasTank/refillJournal");
  assert.ok(await tankBusy(tank));
  const {checkpoint:saveObservation}=await import("../../src/chrome/gasTank/refillJournal");
  await assert.rejects(saveObservation({...durable[alarm],id:"other-request"}),/pending/);
  await Promise.all([recoverRefill(alarm),recoverRefill(alarm)]);
  const detached = await getTxById(detachedId);
  assert.equal(detached?.gasTank?.stage,"paused");
  assert.equal(detached?.gasTank?.destinationTxHash,destination);
  assert.equal(await tankBusy(tank),false);
  assert.equal(signed.length,1);
  assert.equal(permits.length,2);

  for (const live of [false,true]) {
    const id="known-hash-"+live;
    await addTxToHistory({...row!,id,status:"pending"});
    await saveObservation({...durable[alarm],id,step:"broadcasting"});
    if (live) await chrome.storage.session.set({[alarm]:{...checkpoint,pending:{...pending,id},step:"broadcasting"}});
    await recoverRefill(alarm);
    assert.equal((harness.stores.local["txResult:"+id] as any).result.txHash,row!.txHash);
    assert.equal(signed.length,1);
    assert.equal(await tankBusy(tank),false);
  }
  const {savePendingUserOperation,getPendingUserOperations}=await import("../../src/chrome/feePayment/pendingOperations");
  await savePendingUserOperation({family:"gasTankRefill",version:1,txId:"never-sent",userOperationHash:source as `0x${string}`,sender:tank,chainId:8453,createdAt:Date.now()});
  await saveObservation({...durable[alarm],id:"never-sent",step:"prepared",baseOp:source});
  await recoverRefill(alarm);
  assert.deepEqual(await getPendingUserOperations(),[]);
  const {expiredUnused}=await import("../../src/chrome/gasTank/refillSettlement");
  for (const base of [true,false]) {
    const entry={...durable[alarm],validBefore:Math.floor(now()/1000)-100,
      ...(base && {baseOp:source,authorizationNonce:"0"})};
    assert.equal(await expiredUnused(entry),true);
    permitUsed=true;
    assert.equal(await expiredUnused(entry),false);
    permitUsed=false;
    assert.equal(await expiredUnused({...entry,validBefore:Math.floor(now()/1000)+600}),false);
  }
  for (const batch of [false,true]) {
    const id = "interrupted-prepared-"+batch;
    const key = batch ? "pendingBatchTxRequests" : "pendingTxRequests";
    await chrome.storage.local.set({[key]:[{...pending,id}]});
    await addTxToHistory({id,tx:pending.tx,chainId:42161,chainName:"Arbitrum",origin:"WalletChan",
      status:"processing",createdAt:Date.now(),favicon:null,gasTank:checkpoint.meta});
    await saveObservation({...durable[alarm],id,batch,step:"prepared"});
    await recoverRefill(alarm);
    assert.equal((await getTxById(id))?.status,"failed");
    assert.deepEqual(harness.stores.local[key],[]);
    assert.equal(await tankBusy(tank),false);
    assert.equal(permits.length,2);
  }

  const recoveredCross="cross-hash";
  await addTxToHistory({...row!,id:recoveredCross,status:"success"});
  await chrome.storage.local.set({bundleStatuses:[{id:"recovered-bundle",status:100},{id:"settled",status:500}]});
  await saveObservation({...durable[alarm],id:recoveredCross,step:"broadcasting",
    route:{transactionIds:["recovered-send"],bundleIds:["recovered-bundle","settled"]}});
  await recoverRefill(alarm);
  assert.equal((harness.stores.local["txResult:recovered-send"] as any).result.txHash,row!.txHash);
  assert.equal((harness.stores.local.bundleStatuses as any)[0].status,200);
  assert.equal((harness.stores.local.bundleStatuses as any)[1].status,500);
  assert.equal(signed.length,1);
  const refundId="refund-after-restart";
  await addTxToHistory({id:refundId,tx:pending.tx,chainId:42161,chainName:"Arbitrum",origin:"WalletChan",
    status:"processing",createdAt:Date.now(),favicon:null,gasTank:checkpoint.meta});
  await saveObservation({...durable[alarm],id:refundId});
  noRefundHash=true;
  await recoverRefill(alarm);
  assert.ok(await tankBusy(tank));
  noRefundHash=false;
  refund=999999n;
  await recoverRefill(alarm);
  assert.equal((await getTxById(refundId))?.gasTank?.refundUsdc,undefined);
  assert.ok(await tankBusy(tank));
  refund=500000n;
  await recoverRefill(alarm);
  const returned=await getTxById(refundId);
  assert.equal(returned?.gasTank?.refundUsdc,"0.5");
  assert.equal(returned?.gasTank?.refundHash,refundHash);
  assert.equal(returned?.gasTank?.stage,"failed");
  assert.equal(await tankBusy(tank),false);
  assert.equal(signed.length,1);
  assert.equal(permits.length,2);

  tokenRefund=true;
  wrongRefund=true;
  await addTxToHistory({id:"usdc-return",tx:pending.tx,chainId:42161,chainName:"Arbitrum",origin:"WalletChan",
    status:"processing",createdAt:Date.now(),favicon:null,gasTank:checkpoint.meta});
  await saveObservation({...durable[alarm],id:"usdc-return",refund:{chainId:42161,recipient:owner.address,
    currency:"0xaf88d065e77c8cC2239327C5EDb3A432268e5831"}});
  await recoverRefill(alarm);
  assert.equal(await tankBusy(tank),true);
  wrongRefund=false;
  await recoverRefill(alarm);
  assert.equal((await getTxById("usdc-return"))?.gasTank?.refundDestinationUsdc,"0.5");
  assert.equal(await tankBusy(tank),false);
  tokenRefund=false;
  nativeRefund=true;
  await addTxToHistory({id:"native-return",tx:pending.tx,chainId:42161,chainName:"Arbitrum",origin:"WalletChan",
    status:"processing",createdAt:Date.now(),favicon:null,gasTank:checkpoint.meta});
  await saveObservation({...durable[alarm],id:"native-return"});
  await recoverRefill(alarm);
  const native=await getTxById("native-return");
  assert.ok(native?.gasTank?.refundNative);
  assert.equal(native?.gasTank?.destinationTxHash,undefined);
  assert.equal(await tankBusy(tank),false);
  nativeRefund=false;
  const {updateTxInHistory}=await import("../../src/chrome/txHistoryStorage");
  const droppedOriginal={...row!,id:"dropped-refill",status:"pending" as const};
  await addTxToHistory(droppedOriginal);
  await updateTxInHistory(droppedOriginal.id,{status:"dropped",replacedByTxId:"speed-up"});
  const dropped=await getTxById(droppedOriginal.id);
  assert.equal(dropped?.gasTank?.destinationTxHash,destination);
  assert.equal(dropped?.status,"dropped");
  assert.equal(refillStatus(dropped!),null);

  // Browser restart after dispatch may have sent the first step, never the tail.
  const interrupted="interrupted-sequence";
  for(const id of [interrupted+":leg:0",interrupted]) {
    await addTxToHistory({id,tx:pending.tx,chainId:42161,chainName:"Arbitrum",origin:"Swap",
      status:"processing",createdAt:Date.now(),favicon:null,...(id===interrupted && {gasTank:checkpoint.meta})});
  }
  await saveObservation({...durable[alarm],id:interrupted,step:"broadcasting",sequenceLength:2,leg:0});
  const sentBeforeRecovery=signed.length;
  await recoverRefill(alarm);
  await recoverRefill(alarm);
  assert.equal(signed.length,sentBeforeRecovery);
  assert.equal((await getTxById(interrupted+":leg:0"))?.broadcastUncertain,true);
  assert.equal((await getTxById(interrupted))?.broadcastUncertain,false);
  assert.match((await getTxById(interrupted))?.error ?? "",/Skipped/);
  assert.deepEqual(harness.stores.local.gasTankObservations,{});

  const {retryInputs}=await import("../../src/chrome/history/refillRetry");
  const {groupHistory,checkSplit,failOriginal}=await import("../../src/chrome/gasTank/groupExecution");
  // A setup step and a bridge are one editable intent. Keep the provider payload out of it.
  const bridgeReview:any={review:{kind:"swap",entries:[
    {tx:pending.tx,origin:"Approve",favicon:null},
    {tx:pending.tx,origin:"Bridge",favicon:null,bridge:{sourceChainId:42161,destinationChainId:8453,receiverAddress:owner.address},
      swapMeta:{sellTokenSymbol:"USDC",buyTokenSymbol:"ETH"},
      refillRetry:{sell:pending.tx.to,sellDecimals:6,buy:"0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
        buyDecimals:18,amount:"5432100",slippageBps:25,calldata:"0xdeadbeef"}}
  ]}};
  const history=groupHistory(bridgeReview);
  await addTxToHistory({...row!,...history,id:"expired-bridge",status:"failed",txHash:undefined,
    gasTank:{...row!.gasTank!,stage:"paused"}});
  const restored=(await getTxById("expired-bridge"))!;
  assert.doesNotMatch(JSON.stringify(restored.swapMeta),/deadbeef/);
  const form=retryInputs(restored,"a",owner.address);
  assert.equal(form?.amount,"5.4321");
  assert.equal(form?.buyChainId,8453);
  assert.equal(form?.sell.chainId,42161);
  assert.equal(form?.slippageBps,25);
  bridgeReview.review.entries.push(bridgeReview.review.entries[1]);
  assert.equal(groupHistory(bridgeReview).swapMeta?.refillRetry,undefined);
  const split={...pending,id:"parent:split:0",parentBundleId:"parent",bundleIndex:0} as const;
  await assert.rejects(checkSplit(split));
  await chrome.storage.local.set({bundleStatuses:[{id:"parent",chainId:42161,status:100,splitMode:true,
    splitNextIndex:0,splitContext:{accountId:"a"}}]});
  await checkSplit(split);
  await assert.rejects(checkSplit({...split,bundleIndex:1}));
  await addTxToHistory({...row!,id:split.id,parentBundleId:"parent",bundleIndex:0});
  await failOriginal(split.id,"Refill expired");
  assert.equal((harness.stores.local.bundleStatuses as any)[0].status,400);

  const disconnected={...pending,accountType:"seedPhrase" as const,trustedInternal:undefined,id:"missing-route",
    walletConnect:{topic:"ended",method:"eth_sendTransaction",requestId:4,peerName:"Example"}};
  await assert.rejects(validateOriginal(disconnected,gas,4,1n,true));
  assert.equal(signed.length,1);
  const {confirmGroup}=await import("../../src/chrome/gasTank/groupReview");
  const {resetNonce}=await import("../../src/chrome/forceInclusion/nonceManager");
  const {encodeBatchCalls}=await import("../../src/chrome/batch/batchTxEncoding");
  autoFill=true;
  refund=0n;
  for(const kind of ["swap","bridge","batch","singleBatch"] as const) {
    resetNonce(owner.address,42161);
    unlock();
    funded=false; permits.length=0; signed.length=0;
    const id="group-"+kind;
    const {to,data,value}=pending.tx;
    const isBatch=kind==="batch" || kind==="singleBatch";
    const calls:any=kind==="swap" || kind==="singleBatch"?[{to,data,value}]:[{to,data:"0x01020304",value},{to,data,value}];
    const delegation=calls.length>1?{delegate,needsAuth:true,onchainDelegate:null}:undefined;
    const deadline=Date.now()+55000;
    const entries=calls.map((call:any)=>({origin:"Swap",favicon:null,tx:{...pending.tx,...call},
      reviewExpiresAt:deadline,swapMeta:{sellTokenSymbol:"ABC",buyTokenSymbol:"ETH"},
      ...(kind==="bridge"?{bridge:{destinationChainId:8453,requestHash:"route",destinationTxHash:destination}}:{})}));
    const group:any=isBatch?{kind:"batch",calls,delegation}:
      {kind:"swap",entries,accountId:"a",from:owner.address,chainId:42161,delegation};
    if(isBatch) await chrome.storage.local.set({pendingBatchTxRequests:[{...pending,id,
      chainId:42161,params:{from:owner.address,chainId:"0xa4b1",calls,version:"1.0"}}],
      bundleStatuses:[{id,status:100}]});
    if(kind==="swap") {
      const missing=structuredClone(group);
      delete missing.entries[0].reviewExpiresAt;
      await assert.rejects(quoteRefill(id,missing),/Refresh swap/);
    }
    if(kind==="bridge") {
      const expired=structuredClone(group);
      expired.entries[0].reviewExpiresAt=Date.now()-1;
      await assert.rejects(quoteRefill(id,expired));
      await assert.rejects(quoteRefill(id,{...group,delegation:undefined}));
    }
    const review=await quoteRefill(id,group);
    assert.ok("quoteId" in review);
    if(!isBatch) assert.ok(review.expiresAt<=deadline);
    const changed=structuredClone(group);
    if(isBatch) changed.calls[0].to=tank;
    else changed.entries[0].tx.to=tank;
    assert.equal((await confirmGroup(id,review.quoteId!,changed,[gas as any])).success,false);
    assert.equal(permits.length,0);
    if(kind==="bridge") bridgeWaitStarted=now();
    delegationOutage=kind==="batch";
    const accepted=await confirmGroup(id,review.quoteId!,group,[gas as any]);
    assert.ok(accepted.success,JSON.stringify({kind,accepted,unknown}));
    if (kind==="batch") {
      for(let i=0;i<300 && !failedReads;i++) await new Promise(r=>setTimeout(r,10));
      assert.ok(failedReads);
      assert.equal(signed.length,0);
      delegationOutage=false;
    }
    assert.equal((await confirmGroup(id,review.quoteId!,group,[gas as any])).success,false);
    for(let i=0;i<1200 && harness.stores.session[alarm];i++) await new Promise(r=>setTimeout(r,20));
    if(kind==="bridge") {
      assert.ok(bridgePolls > 2);
      assert.ok(now()-bridgeWaitStarted >= 11000);
      assert.equal(permits.length,2);
      bridgeWaitStarted=0;
    }
    const saved=await getTxById(accepted.txIds![0]);
    assert.equal(signed.length,1,JSON.stringify({kind,saved,unknown}));
    assert.equal(await recoverTransactionAddress({serializedTransaction:signed[0]}),owner.address);
    const sent=parseTransaction(signed[0]);
    assert.equal(sent.data,delegation?encodeBatchCalls(calls,owner.address).data:data);
    assert.equal(sent.gas,delegation?150000n:100000n);
    assert.equal(sent.nonce,4);
    assert.equal(saved?.gasTank?.destinationTxHash,destination);
    if(isBatch) {
      assert.deepEqual(harness.stores.local.pendingBatchTxRequests,[]);
      assert.equal((harness.stores.local.bundleStatuses as any)[0].txHash,saved?.txHash);
    } else assert.equal(saved?.swapMeta?.buyTokenSymbol,"ETH");
    if(kind==="bridge") assert.equal(saved?.bridge?.destinationChainId,8453);
  }

  for (const mode of ["success","revert","expiry","nonceDrift"]) {
    const revert=mode==="revert";
    expireAfterApproval=mode==="expiry";
    nonceDrift=mode==="nonceDrift";
    resetNonce(owner.address,42161);
    unlock();
    funded=false; permits.length=0; signed.length=0;
    sequential=true; revertFirst=revert;
    const id="sequence-"+mode;
    const entries=["0x01020304",pending.tx.data].map((data,index)=>({
      origin:"Swap",favicon:null,tx:{...pending.tx,data},reviewExpiresAt:Date.now()+55000,
      ...(index && {swapMeta:{sellTokenSymbol:"ABC",buyTokenSymbol:"ETH"}})}));
    const group:any={kind:"swap",entries,accountId:"a",from:owner.address,chainId:42161,sequential:true};
    const q=await quoteRefill(id,group);
    assert.ok("quoteId" in q);
    assert.equal((await confirmGroup(id,q.quoteId!,group,[gas as any])).success,false);
    assert.equal(permits.length,0);
    const accepted=await confirmGroup(id,q.quoteId!,group,[gas,{...gas,gasLimit:"120000"}] as any);
    assert.ok(accepted.success,JSON.stringify({accepted,unknown}));
    for(let i=0;i<600 && harness.stores.session[alarm];i++) await new Promise(r=>setTimeout(r,20));
    const last=await getTxById(accepted.txIds![0]);
    const first=await getTxById(accepted.txIds![0]+":leg:0");
    Date.now=now;

    assert.equal(signed.length,mode==="success"?2:1,JSON.stringify({first,last,unknown}));
    assert.equal(permits.length,2);
    for(const [i,raw] of signed.entries()){
      const tx=parseTransaction(raw);
      assert.equal(tx.nonce,4+i);
      assert.equal(tx.data,entries[i].tx.data);
      assert.equal(tx.gas,i?120000n:100000n);
      assert.equal(await recoverTransactionAddress({serializedTransaction:raw}),owner.address);
    }
    assert.equal(last?.gasTank?.destinationTxHash,destination);
    if(mode !== "success") { assert.equal(last?.status,"failed"); assert.equal(last?.gasTank?.stage,"paused"); }
    else assert.equal(last?.txHash,keccak256(signed[1]));
  }
  sequential=false; revertFirst=false; expireAfterApproval=false;
  const {handleConfirmCrossDappBatch}=await import("../../src/chrome/crossDappBatch/confirmation");
  const originalAccounts=harness.stores.local.accounts;
  for(const signer of ["badgeFailure","privateKey","seedPhrase","disconnected"]) {
    const disconnect=signer==="disconnected";
    const accountType=signer==="privateKey" ? signer : "seedPhrase";
    await chrome.storage.local.set({accounts:accountType==="privateKey"
      ? [{id:"a",type:"privateKey",address:owner.address}] : originalAccounts});
    resetNonce(owner.address,42161);
    disconnectOnFunding=disconnect;
    unlock();
    funded=false; permits.length=0; signed.length=0;
    const walletConnect={topic:"synthetic",requestId:disconnect?9:8,method:"eth_sendTransaction",peerName:"Example"};
    const createdAt=Date.now();
    const id="cross-dapp-batch-"+createdAt;
    const entry={origin:"https://example.org",favicon:null,addedAt:createdAt,tx:pending.tx};
    const snapshot={accountId:"a",accountType,chainId:42161,chainName:"Arbitrum",fromAddress:owner.address,
      createdAt,entries:[{...entry,txId:"source-wc",walletConnect},
        {...entry,origin:"WalletChan",txId:"bundle:0",tx:{...pending.tx,data:"0x01020304"},trustedInternal:true,
          source:{kind:"wallet_sendCalls",bundleId:"bundle",callIndex:0,totalCalls:1}}]};
    const calls=snapshot.entries.map(({tx:{to,data,value}})=>({to,data,value}));
    const group:any={kind:"crossDapp",snapshot,calls,delegation:{delegate,needsAuth:true,onchainDelegate:null}};
    await chrome.storage.local.set({deliveries:[],crossDappBatch:snapshot,bundleStatuses:[{id:"bundle",status:100}],
      walletConnectPendingRequests:{"source-wc":{...walletConnect,id:"source-wc",kind:"transaction",timestamp:createdAt}}});
    await failOriginal(id+":interrupted","Not accepted",{step:"prepared",
      route:{transactionIds:["source-wc"],bundleIds:["bundle"]}});
    assert.equal((harness.stores.local.bundleStatuses as any)[0].status,100);
    assert.deepEqual(harness.stores.local.deliveries,[]);
    const q=await quoteRefill(id,group);
    assert.ok("quoteId" in q);
    const payment={gasTankQuoteId:q.quoteId!,group};
    await chrome.storage.local.set({crossDappBatch:{...snapshot,entries:snapshot.entries.slice().reverse()}});
    assert.equal((await handleConfirmCrossDappBatch("",[gas as any],"native",undefined,payment)).success,false);
    assert.equal(permits.length,0);
    await chrome.storage.local.set({crossDappBatch:snapshot});
    if (signer==="badgeFailure") {
      const remove=chrome.storage.local.remove;
      chrome.storage.local.remove=(async (keys:string|string[])=>{
        await remove.call(chrome.storage.local,keys);
        if (keys==="crossDappBatch") throw Error("Post-removal failure");
      }) as typeof remove;
      try {
        assert.equal((await handleConfirmCrossDappBatch("",[gas as any],"native",undefined,payment)).success,false);
      } finally { chrome.storage.local.remove=remove; }
      assert.equal(permits.length,0);
      assert.equal(harness.stores.local.crossDappBatch,undefined);
      assert.equal((harness.stores.local.bundleStatuses as any)[0].status,400);
      assert.equal((harness.stores.local.deliveries as any)[0].response.error.message,"Request handoff failed");
      continue;
    }
    nextDraft={...snapshot,createdAt:createdAt+1,entries:[]};
    const accepted=await handleConfirmCrossDappBatch("",[gas as any],"native",undefined,payment);
    assert.ok(accepted.success,JSON.stringify({accepted,unknown}));
    for(let i=0;i<600 && harness.stores.session[alarm];i++) await new Promise(r=>setTimeout(r,20));
    const saved=await getTxById((accepted as any).txIds[0]);
    assert.equal(signed.length,disconnect?0:1,JSON.stringify({saved,unknown}));
    assert.deepEqual(harness.stores.local.crossDappBatch,nextDraft);
    nextDraft=undefined;
    const bundle=(harness.stores.local.bundleStatuses as any)[0];
    if(disconnect) assert.equal(bundle.status,400);
    else {
      assert.equal(parseTransaction(signed[0]).data,encodeBatchCalls(calls as any,owner.address).data);
      assert.equal(bundle.txHash,keccak256(signed[0]));
      assert.equal(saved?.txHash,bundle.txHash);
      assert.deepEqual(harness.stores.local.deliveries,[{topic:"synthetic",
        response:{id:8,jsonrpc:"2.0",result:bundle.txHash}}]);
      assert.equal(saved?.gasTank?.destinationTxHash,destination);
    }
  }

  for (const disconnect of [false,true]) {
    resetNonce(owner.address,42161);
    disconnectOnFunding=disconnect;
    unlock();
    funded=false; permits.length=0; signed.length=0;
    const walletConnect={topic:"synthetic",requestId:disconnect?4:3,method:"eth_sendTransaction",peerName:"Example"};
    const wc={...pending,id:"wc-refill-"+walletConnect.requestId,trustedInternal:undefined,origin:"https://example.org",walletConnect};
    await chrome.storage.local.set({deliveries:[],pendingTxRequests:[wc],walletConnectPendingRequests:{
      [wc.id]:{...walletConnect,id:wc.id,kind:"transaction",timestamp:Date.now()},
    }});
    const wcQuote=await quoteRefill(wc.id);
    assert.ok("quoteId" in wcQuote);
    const accepted=await confirm(wc.id,"",undefined,"transfer",gas,false,"native",undefined,4,wcQuote.quoteId);
    assert.equal(accepted.success,true);
    for(let i=0;i<600 && harness.stores.session[alarm];i++) await new Promise(r=>setTimeout(r,20));
    assert.equal(signed.length,disconnect?0:1);
    assert.deepEqual(harness.stores.local.deliveries,disconnect?[]:[{topic:"synthetic",
      response:{id:3,jsonrpc:"2.0",result:keccak256(signed[0])}}]);
    assert.deepEqual(harness.stores.local.walletConnectPendingRequests,{});
    if(disconnect) {
      const stopped=await getTxById(wc.id);
      assert.equal(stopped?.gasTank?.destinationTxHash,destination);
      assert.equal(stopped?.gasTank?.stage,"paused");
    }
  }

  unlock();
  // The same account can pay natively after receiving a refill. Probe the
  // delegate once per confirmation, then recheck the account before signing.
  resetNonce(owner.address,42161);
  signed.length = 0;
  const createdAt = Date.now();
  const batch = {accountId:"a",accountType:"seedPhrase",chainId:42161,chainName:"Arbitrum",
    fromAddress:owner.address,createdAt,entries:["native-a","native-b"].map(txId => ({
      txId,origin:"WalletChan",trustedInternal:true,favicon:null,addedAt:createdAt,tx:pending.tx,
    }))};
  await chrome.storage.local.set({crossDappBatch:batch});
  for (const mode of ["changed","stable"] as const) {
    nativeBatch = mode;
    ownerReads = capabilityReads = 0;
    const result = await handleConfirmCrossDappBatch("",[gas as any]);
    assert.equal(result.success, mode === "stable", JSON.stringify(result));
    assert.equal(capabilityReads, 1);
    assert.equal(ownerReads, 2);
    assert.equal(signed.length, mode === "stable" ? 1 : 0);
    if (mode === "changed") assert.match(result.error!, /Delegation changed/);
  }
  assert.equal(parseTransaction(signed[0]).nonce, 4);
});
