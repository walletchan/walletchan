import { readRegistry, tankKey } from "../../src/chrome/gasTank/registry";
import assert from "node:assert/strict";
import test from "node:test";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { decodeFunctionData, erc20Abi, keccak256, parseTransaction, toHex, padHex, toEventSelector } from "viem";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";

test("top up stays pinned to the active tank when another account funds it", async t => {
  const rpcUrl = "https://base.example";
  const {privateKeyToAddress} = await import("viem/accounts");
  const privateKey = toHex(123456n, {size:32});
  const payer = privateKeyToAddress(privateKey);
  const harness = createChromeStorageHarness({
    sync: { activeAccountId: "a", autoLockTimeout: 60000, networksInfo: { Base: { chainId: 8453, rpcUrl }, Arbitrum:{chainId:42161,rpcUrl:"https://arb.example"} } },
    local: { accounts: [{ id: "a", type: "seedPhrase", seedGroupId: "s", derivationIndex: 0,
      address: "0x9858effd232b4033e47d90003d41ec34ecaeda94" }, { id: "b", type: "privateKey", address: payer }], seedGroups: [{ id: "s", accountCount: 1 }] },
  });
  Object.assign(globalThis, { indexedDB: new IDBFactory(), IDBKeyRange });
  Object.assign(chrome, { notifications: { create: (id: string, _options: unknown, done: (id: string) => void) => done(id) } });
  Object.assign(chrome.runtime, { getURL: (path: string) => "chrome-extension://fixture/" + path });
  const original = globalThis.fetch;
  // Receipt enrichment outlives the handler. Keep this isolated test process
  // offline until those background tasks have drained.
  process.once("beforeExit", () => { globalThis.fetch = original; harness.restore(); });
  const { handleWithdrawal } = await import("../../src/chrome/gasTank/handlers");
  const { USDC } = await import("../../src/chrome/gasTank/policy");
  const cache = await import("../../src/chrome/sessionCache");
  const vault = await import("../../src/chrome/mnemonicStorage");
  const tank = "0x6564dC6dD4d02A0Dd13bE03E9C9AFE4442a9762F";

  const password = "synthetic-master";
  await vault.storeMnemonic("s", "abandon ".repeat(11) + "about", { kind: "password", password });
  cache.setCachedPasswordType("master");
  cache.setCachedPasswordDirect(password);
  t.after(() => cache.clearInMemoryAuthCache());
  cache.setCachedVault([{ id: "b", privateKey }]);
  const { handleFunding } = await import("../../src/chrome/gasTank/funding");
  const { updateTxInHistory, addTxToHistory } = await import("../../src/chrome/txHistoryStorage");
  let rejectSend = false;
  let network = "0x2105";
  let balance = 10000000n, count = 0, receiptReads = 0;
  let signed: ReturnType<typeof parseTransaction> | undefined;
  const hash = "0x" + "33".repeat(32);
  const receipt = (transactionHash: string) => ({ transactionHash, status: "0x1",
    blockNumber: "0x12", gasUsed: "0x100", effectiveGasPrice: "0x1",
    logs: [{address: USDC, topics: [toEventSelector("Transfer(address,address,uint256)"),padHex(payer),padHex(tank)],
      data: toHex(5000000n, {size:32})}] });
  const unexpected: string[] = [];
  const refundHash = "0x"+"aa".repeat(32);
  let refundAvailable = false, refundReads = 0;
  globalThis.fetch = async (url, init) => {
    const origin = new URL(String(url)).origin;
    if (origin !== rpcUrl && origin !== "https://arb.example") throw Error("Offline test blocks all external enrichment");
    const { id, method, params } = JSON.parse(String(init?.body));
    const reply = (result: unknown) => Response.json({jsonrpc: "2.0", id, result});
    if (origin === "https://arb.example") {
      if (method === "eth_chainId") return reply("0xa4b1");
      if (method !== "eth_getTransactionReceipt" || params[0] !== refundHash) {
        unexpected.push(method); throw Error(method);
      }
      refundReads++;
      return reply(refundAvailable ? {...receipt(refundHash),blockHash:"0x"+"cc".repeat(32),
        logs:[{address:USDC,topics:[toEventSelector("Transfer(address,address,uint256)"),padHex(tank),padHex(payer)],
          data:toHex(4980000n,{size:32})}]} : null);
    }
    switch(method) {
      case "eth_blockNumber": return reply("0x12");
      case "eth_getStorageAt": return reply(toHex(0n, {size:32}));
      case "eth_fillTransaction": return Response.json({jsonrpc:"2.0",id,error:{code:-32601,message:"unsupported"}});
      case "eth_chainId": return reply(network);
      case "eth_getCode": return reply("0x");
      case "eth_getTransactionCount": return reply("0x0");
      case "eth_call": return reply(toHex(balance, {size:32}));
      case "eth_getBalance": return reply("0x1000000000000000");
      case "eth_getTransactionReceipt":
        if (params[0] === hash) receiptReads++;
        return reply(receipt(params[0]));
      case "eth_sendRawTransactionSync":
      case "eth_sendRawTransaction":
        if (rejectSend) return Response.json({ jsonrpc: "2.0", id, error: {
          code: -32003, message: "insufficient funds for gas * price + value: have 320962526311361 want 321814656911361",
        } });
        count++;
        signed = parseTransaction(params[0]);
        return reply(method.endsWith("Sync") ? receipt(keccak256(params[0])) : keccak256(params[0]));
      default: unexpected.push(method); throw Error(method);
    }
  };
  const base = { accountId: "a", payerId: "b", from: payer };
  const input = { amount: "5000000", token: USDC, symbol: "USDC", chainId: 8453, slippageBps: 100 };
  const quote = async () => {
    const q = await handleFunding({...base, action: "quote", input });
    assert.ok("entries" in q);
    return q;
  };
  const confirm = (id: string, overrides = {}) => handleFunding({...base, ...input, id, action: "confirm",
    output: input.amount, minimum: input.amount, feeToken: "native",
    gas: [{gasLimit:"100000",maxFeePerGas:"20000000",maxPriorityFeePerGas:"1000000"}], ...overrides});
  const first = await quote();
  for (const change of [{amount:"9"}, {token:payer}, {from:tank}, {chainId:1}, {minimum:"1"},
    {payerId:"a"}, {accountId:"b"}, {output:"10"}]) assert.equal((await confirm(first.id, change)).success, false);
  balance = 1n;
  assert.equal((await confirm(first.id)).success, false);
  balance = 10000000n;
  assert.equal((await confirm(first.id)).success, false);
  assert.equal(count, 0);
  network = "0x1";
  assert.equal((await confirm((await quote()).id)).success, false);
  network = "0x2105";
  assert.equal((await confirm((await quote()).id, { gas: [{}] })).success, false);
  assert.equal(count, 0);
  rejectSend = true;
  const rejected = await quote();
  const failure = await confirm(rejected.id);
  assert.ok(!failure.success && "broadcastRejected" in failure && failure.broadcastRejected);
  assert.match(failure.error!, /Insufficient funds/);
  assert.equal((await confirm(rejected.id)).success, false);
  const { getTxHistory, discardUnbroadcastTx } = await import("../../src/chrome/txHistoryStorage");
  assert.deepEqual(await getTxHistory(), []);
  const firstId = tankKey({group:"s",index:0});
  const empty = await handleWithdrawal({ accountId: "a", action: "history", tankId:firstId });
  assert.ok("rows" in empty && empty.rows?.length === 0);
  rejectSend = false;
  const q = await quote();
  const results = await Promise.all([confirm(q.id), confirm(q.id)]);
  assert.equal(count, 1, JSON.stringify({results, unexpected}));
  assert.ok(signed?.data);
  assert.equal(signed.nonce, 0, "rejected attempt releases its nonce");
  assert.equal(signed.to?.toLowerCase(), USDC.toLowerCase());
  assert.deepEqual(decodeFunctionData({abi:erc20Abi,data:signed.data}).args, [tank, 5000000n]);
  const history = async () => {
    const tankId = (await readRegistry()).active;
    const result = await handleWithdrawal({ accountId: "a", action: "history", tankId:tankId ? tankKey(tankId) : firstId });
    assert.ok("rows" in result);
    return result.rows!;
  };
  const row = (await history())[0];
  assert.equal(row.recipient.toLowerCase(), payer.toLowerCase());
  assert.equal(row.amount, "5");
  const bridge = { sourceChainId: 42161, destinationChainId: 8453, destinationChainName: "Base", receiverAddress: tank };
  const arbUsdc = "0xaf88d065e77c8cc2239327c5edb3a432268e5831";
  await addTxToHistory({ id: "top-up-bridge", tx: { from: payer, chainId: 42161 }, chainId: 42161,
    createdAt: Date.now() + 100, status: "success", origin: "test", chainName: "Arbitrum", favicon: null,
    txHash: "0x" + "44".repeat(32), bridge,
    swapMeta: { ...q.entries[0].swapMeta!, tankFunding: {kind:"bridge", output:"5100000",minimum:"4900000",recipient:tank,
      source:"5 USDC", input:{token:arbUsdc, amount:"5000000", decimals:6}} } });
  await updateTxInHistory("top-up-bridge", {status:"pending",broadcastUncertain:true});
  assert.equal(await discardUnbroadcastTx("top-up-bridge"), false);
  assert.equal((await history())[0].broadcastUncertain, true);
  await updateTxInHistory("top-up-bridge", {status:"success",broadcastUncertain:false});
  assert.equal((await history())[0].status, "pending");
  await updateTxInHistory("top-up-bridge", {bridge:{...bridge,destinationTxHash:hash,bungeeStatusCode:3}});
  const delivered = (await history())[0];
  assert.equal(delivered.status, "success");
  assert.equal(delivered.amount, "5");
  assert.equal(delivered.recipient.toLowerCase(), payer.toLowerCase());
  assert.equal(delivered.sourceChainId, 42161);
  assert.equal(delivered.sourceToken, arbUsdc);
  assert.equal(delivered.sourceLogo, q.entries[0].swapMeta!.sellTokenLogo);
  assert.equal(receiptReads, 1);
  assert.equal((await history()).length, 2);
  assert.equal(receiptReads, 1);
  await updateTxInHistory("top-up-bridge", {bridge:{...bridge,bungeeStatusCode:7}});
  assert.equal((await history())[0].status, "failed");
  const sourceTxHash="0x"+"55".repeat(32);
  await addTxToHistory({ id:"top-up-refund", tx:{from:payer,chainId:42161}, chainId:42161,
    createdAt:Date.now()+200,status:"success",origin:"test",chainName:"Arbitrum",favicon:null,
    txHash:sourceTxHash,bridge:{...bridge,sourceTxHash,refundTxHash:refundHash,bungeeStatusCode:7},
    swapMeta:{...q.entries[0].swapMeta!,tankFunding:{kind:"bridge",output:"5100000",minimum:"4900000",
      recipient:tank,input:{token:USDC,amount:"5000000",decimals:6}}}});
  const reported = (await history())[0];
  assert.equal(reported.refundReported,true);
  assert.equal(reported.refunded,false);
  refundAvailable=true;
  const confirmed = (await history())[0];
  assert.equal(confirmed.refunded,true);
  assert.equal(confirmed.status,"failed");
  assert.equal(confirmed.recipient,payer);
  assert.deepEqual(confirmed.refund,{hash:refundHash,amount:"4.98",symbol:"USDC"});
  assert.deepEqual((await history())[0].refund,confirmed.refund);
  assert.equal(refundReads,2);
  const { selectTankSeed } = await import("../../src/chrome/gasTank/selection");
  const { resolveTank } = await import("../../src/chrome/gasTank/snapshot");
  const select = (seedGroupId: string) => selectTankSeed({action:"select",seedGroupId});
  const originalRows = (await history()).map(row => row.id);
  const sameSeedQuote = await quote();
  await selectTankSeed({action:"add",seedGroupId:"s"});
  const second = await resolveTank("b");
  assert.notEqual(second.address, tank);
  await assert.rejects(handleWithdrawal({accountId:"a", action:"history", tankId:firstId}), /Seed changed/);
  await assert.rejects(confirm(sameSeedQuote.id), /Seed changed/);
  assert.deepEqual(await history(), []);
  assert.equal((await quote()).entries[0].swapMeta?.tankFunding?.recipient, second.address);
  await select("s");
  const stale = await quote();
  await vault.storeMnemonic("other", "test ".repeat(11) + "junk", { kind:"password", password });
  await chrome.storage.local.set({seedGroups:[{id:"s",accountCount:1},{id:"other",backupPending:true,accountCount:0}]});
  await assert.rejects(select("removed"), /Seed changed/);
  await select("other");
  await assert.rejects(confirm(stale.id), /Seed changed/);
  await assert.rejects(handleFunding({...base, action:"quote", input, tankId:"s"}), /Seed changed/);
  const other = await resolveTank("b");
  assert.notEqual(other.address,tank);
  assert.deepEqual(await history(),[]);
  const next = await quote();
  assert.equal(next.entries[0].swapMeta?.tankFunding?.recipient,other.address);
  await addTxToHistory({id:"other-topup",tx:{from:payer,chainId:8453},chainId:8453,createdAt:Date.now(),
    status:"processing",origin:"test",chainName:"Base",favicon:null,swapMeta:next.entries[0].swapMeta});
  assert.deepEqual((await history()).map(row=>row.id),["other-topup"]);
  // A thousand newer unrelated payments must not hide the first tank.
  const { openHistoryDatabase } = await import("../../src/chrome/history/database");
  // Receipt enrichment can trigger retention while this fixture is running.
  // Write the same owner and byte counts as the history repository.
  const { compactHistoryTransaction } = await import("../../src/chrome/history/recordCodec");
  const db = await openHistoryDatabase();
  const batch = db.transaction("transactions","readwrite");
  for (let i=0;i<1001;i++) batch.objectStore("transactions").put(compactHistoryTransaction({
    id:"payment-"+i,createdAt:Date.now()+1000+i,chainId:1,status:"success",tx:{from:payer,chainId:1},
    origin:"test",chainName:"Ethereum",favicon:null,
  }).transaction);
  await new Promise<void>((resolve,reject)=>{batch.oncomplete=()=>resolve();batch.onerror=()=>reject(batch.error);});
  await select("s");
  assert.deepEqual((await history()).map(row=>row.id),originalRows);
  await select("other");
  assert.deepEqual((await history()).map(row=>row.id),["other-topup"]);
  assert.equal(count,1);
  assert.deepEqual(unexpected, []);
});
