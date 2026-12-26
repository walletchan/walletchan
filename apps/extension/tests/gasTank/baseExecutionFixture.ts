import assert from "node:assert/strict";
import { getAddress } from "viem";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { parseSignature, padHex, toEventSelector, encodeAbiParameters, parseAbiParameters, keccak256, parseTransaction, recoverTransactionAddress, recoverTypedDataAddress, toHex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import sample from "./baseQuote.json";

const phrase = "abandon ".repeat(11)+"about";
const owner = mnemonicToAccount(phrase);
const tank = "0x6564dC6dD4d02A0Dd13bE03E9C9AFE4442a9762F";

const source = "0x"+"34".repeat(32);


export function installExecutionBrowser(
  harness: ReturnType<typeof createChromeStorageHarness>,
  onAlarm: (key: string) => void,
) {
  Object.assign(globalThis,{indexedDB:new IDBFactory(),IDBKeyRange});
  Object.assign(chrome,{alarms:{create: async (key:string)=>{onAlarm(key);},clear:async()=>true},
    action:{setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{}},
    notifications:{create:(id:string,_o:unknown,done:(s:string)=>void)=>done(id)}});
  Object.assign(chrome.runtime,{getURL:(p:string)=>"chrome-extension://test/"+p});
  const original = globalThis.fetch;
  process.once("beforeExit",()=>{globalThis.fetch=original;harness.restore();});
}

export async function exerciseBase(t:import("node:test").TestContext, device:boolean, rejectOriginal = false, lostReceipt: false | "restart" | "session" = false) {
  const pending = { id:"refill-test", accountId:"a", accountAddress:owner.address, accountType:device?"ledger":"privateKey",
    tx:{from:owner.address,chainId:8453,to:"0xCD8a6B04d43c9f12E1319603Ab73881A30dF7a21",value:"0x0",data:"0xabcdef01"},
    trustedInternal:true, origin:"WalletChan", chainName:"Base", favicon:null, timestamp:Date.now() };
  const harness = createChromeStorageHarness({
    sync:{activeAccountId:"a",autoLockTimeout:60000,networksInfo:{
      Base:{chainId:8453,hidden:true,rpcUrl:"https://base.example"}}},
    local:{accounts:[{id:"a",type:pending.accountType,address:owner.address,...(device && {deviceId:"test",hdPath:"m/44'/60'/0'/0/0",hdIndex:0})}],
      seedGroups:[{id:"s",accountCount:1}],pendingTxRequests:[pending]},
  });
  let alarm="";
  installExecutionBrowser(harness, (key) => { alarm = key; });
  const {quoteRefill}=await import("../../src/chrome/gasTank/refillReview");
  const {recoverRefill}=await import("../../src/chrome/gasTank/refillJob");
  const {handleConfirmTransactionAsyncPK:confirm}=await import("../../src/chrome/transactions/localConfirmation");
  const {getTxById,addTxToHistory}=await import("../../src/chrome/txHistoryStorage");
  const {processingTxIds}=await import("../../src/chrome/transactions/runtime");
  const cache=await import("../../src/chrome/sessionCache");
  const {storeMnemonic}=await import("../../src/chrome/mnemonicStorage");
  const urls=await import("../../src/constants/externalUrls");
  const password="synthetic";
  await storeMnemonic("s",phrase,{kind:"password",password});
  cache.setCachedPasswordType("master");cache.setCachedPasswordDirect(password);
  cache.setCachedVault(device?[]:[{id:"a",privateKey:toHex(owner.getHdKey().privateKey!)}]);
  t.after(()=>cache.clearInMemoryAuthCache());
  const { PAYMASTER, USDC } = await import("../../src/chrome/gasTank/policy");
  const { getPackedUserOperationHash } = await import("../../src/chrome/feePayment/submission");
  const { getUserOperationTypedData } = await import("../../src/chrome/feePayment/userOperation");
  const { ENTRY_POINT_V07 } = await import("../../src/chrome/feePayment/constants");
  const reads: string[] = [];
  let tankBalanceReads = 0, sourceReceiptReads = 0;
  let relayCalls = 0;
  let tooSmall = false;
  let failedRefill=false;
  let quote:any, funded=false, nativeBalance=10n**16n;
  const signed:any[]=[], unknown:string[]=[];
  const price = { maxFeePerGas: "0x2", maxPriorityFeePerGas: "0x1" };
  const paymaster = { paymaster: PAYMASTER, paymasterData: "0xaa",
    paymasterVerificationGasLimit: "0x20", paymasterPostOpGasLimit: "0x30" };
  let nonce = "0x0", balance = 10000000n, broadcasts = 0;

  let code = "0x", allowance = 0n;
  let sent: any, simulated: string | undefined;
  globalThis.fetch = async (url, init) => {
    if(String(url).startsWith(urls.COINGECKO_MARKETS_API)) return Response.json([{id:"ethereum",current_price:1582.28}]);
    if(String(url)===urls.GAS_TANK_QUOTE_URL) {
      relayCalls++;
      if (tooSmall) {
        tooSmall = false;
        return Response.json({errorCode:"AMOUNT_TOO_LOW"}, {status:422});
      }
      const body=JSON.parse(String(init?.body));
      assert.equal(body.destinationChainId,8453);
      quote=JSON.parse(JSON.stringify(sample)
        .replaceAll(getAddress(sample.details.sender), tank)
        .replaceAll(getAddress(sample.details.recipient), owner.address)
        .replaceAll(sample.details.sender,tank.toLowerCase())
        .replaceAll(sample.details.recipient.slice(2),owner.address.toLowerCase().slice(2))
        .replaceAll(sample.details.currencyOut.amount,body.amount));
      quote.steps[1].data.sign.value.deadline=Math.floor(Date.now()/1000)+600;
      return Response.json(quote);
    }
    // Optional history enrichment is offline. Give Node an explicit message so
    // it doesn't reparse the transpiled fixture for each blocked fetch.
    assert.ok(new URL(String(url)).origin === "https://base.example" ||
      String(url) === urls.WALLETCHAN_PIMLICO_PROXY_BASE + "/8453", "Blocked external request");
    const { id, method, params } = JSON.parse(String(init?.body));
    const reply = (result: unknown) => Response.json({ jsonrpc: "2.0", id, result });
    reads.push(method);
    if (method === "eth_call" && params[0].data.startsWith("0x70a08231")) tankBalanceReads++;
    if (method === "eth_getTransactionReceipt" && params[0] === source) sourceReceiptReads++;
    switch (method) {
      case "eth_getCode": return reply(code);
      case "eth_chainId": return reply("0x2105");
      case "eth_getTransactionCount": return reply(params[0].toLowerCase() === tank.toLowerCase() ? nonce : "0x4");
      case "eth_getLogs":
        assert.equal(params[0].fromBlock,"0x100");
        return reply([{address:ENTRY_POINT_V07,transactionHash:source,blockNumber:"0x100",removed:false,
          topics:[toEventSelector("UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)"),
            getPackedUserOperationHash(sent,8453),padHex(tank),padHex(PAYMASTER)],
          data:encodeAbiParameters(parseAbiParameters("uint256,bool,uint256,uint256"),[0n,true,1n,1n])}]);
      case "eth_call":
        if (lostReceipt && funded && params[0].to.toLowerCase()===ENTRY_POINT_V07.toLowerCase())
          return reply(toHex(params[1]==="0x100" ? 1n : 0n,{size:32}));
        if (lostReceipt && funded) return reply("0x"+"ff".repeat(32)); // used Permit2 bitmap
        return reply(toHex(params[0].data.startsWith("0x70a08231") ? balance :
        params[0].data.startsWith("0xdd62ed3e") ? allowance : 0n, { size: 32 }));
      case "pimlico_getTokenQuotes": return reply({ quotes: [{
        token: USDC, paymaster: PAYMASTER, postOpGas: "0x64", exchangeRate: "0xde0b6b3a7640000",
        exchangeRateNativeToUsd: "0x1", balanceSlot: "0x9", allowanceSlot: "0xa",
      }] });
      case "pimlico_getUserOperationGasPrice": return reply({ standard: price, slow: price, fast: price });
      case "pm_getPaymasterData":
      case "pm_getPaymasterStubData": return reply(paymaster);
      case "eth_estimateUserOperationGas":
        simulated=params[0].callData;
        return reply({ callGasLimit: "0x100", verificationGasLimit: "0x200", preVerificationGas: "0x300" });
      case "eth_sendUserOperation":
        broadcasts++;
        sent = params[0];
        return reply(getPackedUserOperationHash(sent, 8453));
      case "eth_getUserOperationReceipt":
        if (lostReceipt) return reply(null);
        if (!funded) throw Error("Mock disconnect");
        return reply({userOpHash:getPackedUserOperationHash(sent,8453),sender:tank,nonce,success:!failedRefill,
          actualGasCost:"0x1",actualGasUsed:"0x1",receipt:{transactionHash:source}});
      case "eth_getBalance":return reply(toHex(nativeBalance + (funded ? BigInt(quote.details.currencyOut.amount) : 0n)));
      case "eth_getStorageAt":return reply(toHex(0n,{size:32}));
      case "eth_getBlockByNumber":return reply({baseFeePerGas:"0x1",timestamp:toHex(Math.floor(Date.now()/1000)),number:"0x100",transactions:[]});
      case "eth_getTransactionReceipt":
        if(params[0]===source) return reply({status:"0x1",transactionHash:source,logs:[{
          address:USDC,topics:[toEventSelector("Transfer(address,address,uint256)"),
            padHex(tank),padHex(PAYMASTER)],data:toHex(507728n,{size:32})},
          {address:ENTRY_POINT_V07,topics:[toEventSelector("UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)"),
            getPackedUserOperationHash(sent,8453),padHex(tank),padHex(PAYMASTER)],
            data:encodeAbiParameters(parseAbiParameters("uint256,bool,uint256,uint256"),[0n,!failedRefill,1n,1n])}]});
        return reply({status:"0x1",transactionHash:params[0],logs:[],blockNumber:"0x100",gasUsed:"0x20",effectiveGasPrice:"0x1"});
      case "eth_fillTransaction":return Response.json({jsonrpc:"2.0",id,error:{code:-32601,message:"unsupported"}});
      case "eth_sendRawTransactionSync":
      case "eth_sendRawTransaction":
        signed.push(params[0]);
        if (rejectOriginal) return Response.json({jsonrpc:"2.0",id,error:{code:-32003,message:"insufficient funds for gas * price + value"}});
        return reply(method.endsWith("Sync")?{status:"0x1",transactionHash:keccak256(params[0]),logs:[],gasUsed:"0x20",effectiveGasPrice:"0x1",blockNumber:"0x100"}:keccak256(params[0]));
      case "eth_blockNumber":return reply("0x100");

      default: throw Error("Unexpected method " + method);
    }
  };
  let prompts=0, reject=true;
  if (device) {
    Object.assign(chrome,{offscreen:{closeDocument:async()=>{}}});
    Object.assign(chrome.runtime,{
      ContextType:{OFFSCREEN_DOCUMENT:"OFFSCREEN_DOCUMENT"},
      getContexts:async()=>[{documentUrl:chrome.runtime.getURL("offscreen.html")}],
      sendMessage:async (m:any)=>{
        if (m.type!=="offscreen:ledgerSignTx") return;
        prompts++;
        assert.equal(broadcasts,0);
        assert.equal(signed.length,0);
        if(reject) throw Error("Rejected");
        const sig=parseSignature(await owner.sign({hash:keccak256(m.unsignedTx)}));
        return {ok:true,payload:{r:sig.r,s:sig.s,v:sig.yParity}};
      }
    });
  }
  const {handleConfirmTransactionAsyncLedger:confirmDevice}=await import("../../src/chrome/ledger/transactionExecution");
  const gas={gasLimit:"100000",maxFeePerGas:"20000000",maxPriorityFeePerGas:"1000000"};
  const submitDevice=(id:string)=>confirmDevice(pending.id,"",undefined,"transfer",gas,false,4,"native",undefined,id);
  const { selectTankSeed } = await import("../../src/chrome/gasTank/selection");
  await assert.rejects(quoteRefill(pending.id), /permission required/);
  await assert.rejects(quoteRefill(pending.id, undefined, "1", true), /permission required/);
  assert.equal(relayCalls,0);
  await selectTankSeed({action:"permissions",version:null,changes:[
    {accountId:"a",address:owner.address,tank:{group:"s",index:0}},
  ]});
  if (device) {
    const first=await quoteRefill(pending.id);
    assert.ok("quoteId" in first);
    assert.equal((await submitDevice(first.quoteId)).success,false);
    assert.equal(prompts,1);
    assert.equal(broadcasts,0);
    assert.ok(!await getTxById(pending.id));
    reject=false;
  }
  relayCalls = 0;
  balance = 499999n;
  await assert.rejects(quoteRefill(pending.id, undefined, "1", true), /Empty tank/);
  assert.equal(relayCalls, 0);
  balance = 10000000n;
  const {getGasTankBalance} = await import("../../src/chrome/gasTank/snapshot");
  const {estimateBalance} = await import("../../src/chrome/gas/reviewBalance");
  const {getGasClient} = await import("../../src/chrome/gas/client");
  const client = await getGasClient(8453);
  assert.ok(client);
  if (!device) {
    const { saveRefillSize } = await import("./preferences");
    await saveRefillSize("0.25");
    tooSmall = true;
    const retry = await quoteRefill(pending.id, undefined, "1", true);
    assert.ok("quoteId" in retry);
    assert.equal(retry.enlarged, true);
    assert.equal(retry.usd, "0.50");
    assert.equal(retry.baseGasCap, "0.05");
    assert.equal(relayCalls, 2);
    assert.equal(broadcasts, 0);
    await saveRefillSize("0.50");
  }
  await Promise.all([getGasTankBalance("a"), estimateBalance(client,8453,owner.address)]);
  reads.length = 0;
  const q=await quoteRefill(pending.id, undefined, "1", true);
  assert.deepEqual(reads, [], "a warm Base quote needs no RPC reads");
  assert.ok("quoteId" in q);
  assert.equal(q.usd,"0.50");
  assert.equal(q.enlarged,false);
  assert.ok(q.expiresAt > Date.now()+55000 && q.expiresAt <= Date.now()+60000);
  const submit=()=>device?submitDevice(q.quoteId):confirm(pending.id,"",undefined,"transfer",gas,false,"native",undefined,4,q.quoteId);
  tankBalanceReads = 0;
  nativeBalance += 1n; // Incoming funds after review must not invalidate the refill.
  const result = await submit(); assert.equal(result.success,true, JSON.stringify({result,unknown}));
  assert.ok(reads.includes("eth_chainId"), "confirmation checks the live network");
  assert.equal(tankBalanceReads, 2, "one live balance before Pimlico and one after preparation");
  assert.equal(reads.filter(method => method === "pimlico_getTokenQuotes").length, 1);
  assert.equal((await submit()).success,false);
  for(let i=0;i<300&&processingTxIds.has(pending.id);i++) await new Promise(r=>setTimeout(r,20));
  assert.equal(q.baseGasCap,"0.05");
  assert.equal(broadcasts,1);
  assert.equal(sent.sender,tank);
  assert.equal(sent.callData,simulated);
  assert.equal(await recoverTypedDataAddress({...getUserOperationTypedData(sent,8453),signature:sent.signature}),tank);
  assert.ok(sent.callData.includes("0a2b8f36"));
  assert.ok(!sent.callData.includes("f".repeat(64)));
  assert.equal(signed.length,0);
  assert.equal((await getTxById(pending.id))?.gasTank?.stage,"refilling");
  assert.ok(!JSON.stringify(harness.stores.session).includes("signature"));
  const durable=structuredClone(harness.stores.local.gasTankObservations) as any;
  const checkpoint=structuredClone(harness.stores.session[alarm]) as any;
  assert.equal(checkpoint.step,"submitted");
  assert.equal(checkpoint.before,String(nativeBalance));
  if (device) {
    assert.equal(prompts,2);
    assert.ok(checkpoint.deviceApproval);
    assert.ok(!JSON.stringify(harness.stores.local).includes(checkpoint.deviceApproval));
    // The popup and device are gone. Only the worker's session checkpoint remains.
    Object.assign(chrome.runtime,{sendMessage:async (m:any)=>{if(m.type==="offscreen:ledgerSignTx") throw Error("Disconnected");}});
  }
  await cache.clearAllAuthState();
  funded=true;
  assert.equal(durable[alarm].baseNonce,sent.nonce);
  if (lostReceipt) {
    const now=Date.now;
    Date.now=()=>(checkpoint.validBefore+30)*1000;
    t.after(()=>{ Date.now=now; });
    if (lostReceipt === "restart") await chrome.storage.session.remove(alarm);
    await recoverRefill(alarm);
    const recovered=await getTxById(pending.id);
    assert.equal(recovered?.gasTank?.sourceTxHash,source,JSON.stringify(reads));
    assert.equal(recovered?.gasTank?.baseGasUsd,"0.0001");
    assert.equal(recovered?.gasTank?.stage,"paused");
    assert.equal(recovered?.status,"failed");
    assert.equal(signed.length,0);
    assert.equal(broadcasts,1);
    assert.deepEqual(harness.stores.local.gasTankObservations,{});
    assert.deepEqual(harness.stores.local.pendingUserOperations,[]);
    return;
  }
  await Promise.all([recoverRefill(alarm),recoverRefill(alarm)]);
  assert.equal(signed.length,1,JSON.stringify({unknown,stage:(await getTxById(pending.id))?.gasTank?.stage}));
  assert.equal(await recoverTransactionAddress({serializedTransaction:signed[0]}),owner.address);
  const row = await getTxById(pending.id);
  assert.equal(sourceReceiptReads, 1, "EntryPoint and debit checks share the verified RPC receipt");
  assert.equal(row?.gasTank?.baseGasUsd,"0.0001");
  assert.equal(row?.gasTank?.destinationTxHash,source);
  assert.equal(parseTransaction(signed[0]).chainId,8453);
  if (rejectOriginal) {
    assert.equal(row?.status,"failed");
    assert.equal(row?.gasTank?.stage,"paused");
    assert.match(row?.error ?? "",/insufficient funds/i);
    assert.ok(!row?.txHash);
    assert.equal(harness.stores.session[alarm],undefined);
    assert.equal(broadcasts,1);
    return;
  }
  if(device) {
    assert.equal(signed[0],checkpoint.deviceApproval);
    for (const mode of ["expired","nonce","gas","data","missing","failed"]) {
      const job=structuredClone(checkpoint);
      const id=job.pending.id="device-"+mode;
      if(mode==="expired") job.expiresAt=Date.now()-1;
      if(mode==="nonce") job.nonce++;
      if(mode==="gas") job.gas.maxFeePerGas="21000000";
      if(mode==="data") job.pending.tx.data="0x12345678";
      if(mode==="missing") delete job.deviceApproval;
      failedRefill=mode==="failed";
      await addTxToHistory({id,tx:{...job.pending.tx,nonce:checkpoint.nonce},chainId:8453,chainName:"Base",origin:"WalletChan",
        status:"processing",createdAt:Date.now(),favicon:null,gasTank:job.meta});
      await chrome.storage.local.set({gasTankObservations:{[alarm]:{...durable[alarm],id}}});
      await chrome.storage.session.set({[alarm]:job});
      await recoverRefill(alarm);
      assert.equal((await getTxById(id))?.gasTank?.stage,failedRefill?"failed":"paused",mode);
      assert.equal(harness.stores.session[alarm],undefined,mode);
      assert.equal(signed.length,1,mode);
    }
    assert.equal((harness.stores.local["txResult:"+pending.id] as any).result.txHash,keccak256(signed[0]));
  }
  assert.equal(broadcasts,1);
}
