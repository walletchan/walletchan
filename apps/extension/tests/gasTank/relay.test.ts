import assert from "node:assert/strict";
import test from "node:test";
import { getAddress, zeroAddress, hashStruct, hashTypedData, padHex } from "viem";
import { canRefill, refillCoverage, maximumGasCost, reviewGas, groupGas, groupValue } from "../../src/constants/gasTank";
import { refillUnits, verifyRelayQuote } from "../../src/chrome/gasTank/relayPolicy";
import { relayStatus, postPermit } from "../../src/chrome/gasTank/relay";
import polygon from "./relayPolygonQuote.json";
import q from "./relayQuote.json";

const intent = {tank:getAddress(q.details.sender), recipient:getAddress(q.details.recipient),
  chainId:42161, wei:q.details.currencyOut.amount, usd:"0.50"} as const;
const now = 1798133294000;

test("captured Relay v3 order commits to the output, both refunds and the EIP-3009 nonce", () => {
  const checked = verifyRelayQuote(q,intent,now);
  assert.equal(checked.amount,531371n);
  assert.equal(checked.fee,31371n);
  assert.equal(verifyRelayQuote(q,{...intent,usd:"1.00"},now).fee,-468629n);
  assert.equal(checked.permit.message.nonce,q.steps[1].data.sign.value.nonce);
  for (const edit of [
    (v:any)=>v.steps.reverse(), (v:any)=>v.steps.push(v.steps[0]),
    (v:any)=>v.steps[1].data.sign.value.nonce=v.requestId,
    (v:any)=>v.steps[0].data.sign.value.funding[0].value="531372",
    (v:any)=>v.steps[0].data.sign.value.refundTo=intent.tank,
    (v:any)=>v.steps[0].data.sign.value.calls[0].callData+="00",
    (v:any)=>v.steps[1].data.sign.types.ReceiveWithAuthorization.reverse(),
    (v:any)=>v.steps[0].data.sign.domain.chainId=1,
    (v:any)=>v.steps[1].data.post.endpoint="https://example.invalid",
    (v:any)=>v.steps[1].data.post.body.requestId=zeroAddress,
    (v:any)=>v.protocol.v2.orderData.inputs[0].refunds[0].recipient=intent.recipient,
    (v:any)=>v.protocol.v2.orderData.output.payments[0].recipient=intent.tank,
    (v:any)=>v.protocol.v2.orderData.output.calls.push("0x00"),
    (v:any)=>v.protocol.v2.orderId=v.requestId, (v:any)=>v.details.currencyIn.amount="9999999",
  ]) {
    const changed = structuredClone(q);
    edit(changed);
    assert.throws(()=>verifyRelayQuote(changed,intent,now));
  }
  for (const change of [{recipient: intent.tank},{chainId:8453},{wei:"1"},{usd:"0.00" as const}])
    assert.throws(()=>verifyRelayQuote(q,{...intent,...change},now));
  assert.throws(()=>verifyRelayQuote(q,intent,now+600000));
});

test("captured Polygon refill delivers POL with a Polygon USDC fallback refund", () => {
  const request = {tank:getAddress(polygon.details.sender), recipient:getAddress(polygon.details.recipient),
    chainId:137, wei:"5000000000000000000", usd:"0.29"};
  const capturedAt = 1798164954000;
  const checked = verifyRelayQuote(polygon, request, capturedAt);
  assert.equal(checked.amount, 327115n);
  assert.equal(checked.refundCurrency.toLowerCase(), "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359");
  for (const edit of [
    (order:any) => order.inputs[0].refunds[1].currency = polygon.details.currencyIn.currency.address,
    (order:any) => order.inputs[0].refunds[1].recipient = request.tank,
    (order:any) => order.output.payments[0].currency = order.inputs[0].refunds[1].currency,
  ]) {
    const changed = structuredClone(polygon);
    edit(changed.protocol.v2.orderData);
    rehashOrder(changed);
    assert.throws(() => verifyRelayQuote(changed, request, capturedAt), /Unverified refill/);
  }
});

test("only ordinary supported local requests use this permit route",()=>{
  const p:any={accountId:"a",accountType:"seedPhrase",accountAddress:intent.recipient,tx:{chainId:42161,to:intent.tank}};
  assert.ok(canRefill(p));
  assert.ok(canRefill({...p,walletConnect:{topic:"test",method:"eth_sendTransaction"}}));
  assert.equal(canRefill({...p,walletConnect:{topic:"test",method:"eth_signTransaction"}}),false);
  assert.ok(canRefill({...p,accountType:"privateKey"}));
  for(const accountType of ["ledger","trezor","gridplus","keycardShell"]) assert.ok(canRefill({...p,accountType}));
  for(const accountType of ["bankr","impersonator","safe","safeBunker"])
    assert.equal(canRefill({...p,accountType}),false);
  for(const key of ["walletConnect","replacement","parentBundleId","delegation7702Meta","privacyShieldMeta","privacyUnshieldMeta"])
    assert.equal(canRefill({...p,[key]:true}),false);
});

test("poll transient failure, require a fill hash and never follow provider URLs",async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  let status="failure";
  const id = verifyRelayQuote(q,intent,now).requestId;
  const hash = "0x"+"11".repeat(32);
  globalThis.fetch=async (url,init)=>{
    const u=new URL(String(url));
    assert.equal(u.origin,"https://api.relay.link");
    assert.equal(init?.redirect,"error");
    if(init?.method==="POST") {
      assert.equal(u.pathname,"/execute/permits/v2");
      assert.deepEqual(JSON.parse(String(init.body)),{requestId:id,kind:"eip3009",api:"swap"});
    }
    return Response.json({status,refundFailReason:"N/A",txHashes:[hash],inTxHashes:[id]});
  };
  await postPermit(id,"eip3009",("0x"+"33".repeat(65)) as `0x${string}`);
  assert.deepEqual(await relayStatus(id),{failed:true,refundPending:false,source:id,destination:undefined});
  status="success";
  assert.equal((await relayStatus(id)).destination,hash);
  status="refund";
  assert.equal((await relayStatus(id)).refundPending,true);
});

import { orderTypes } from "../../src/chrome/gasTank/relayTypes";
import { MAINNET_CHAIN_REGISTRY } from "../../src/constants/chainRegistry";
import { refillDestination, validRefillAmount } from "@walletchan/shared/gasTank";

function rehashOrder(quote: any) {
  const v = quote.protocol.v2;
  const hash = hashStruct({types:orderTypes,primaryType:"Order",data:v.orderData});
  const a = quote.steps[0].data.sign;
  const call = a.value.calls[0];
  call.callData = call.callData.replace(v.orderId.slice(2), hash.slice(2));
  v.orderId = hash;
  quote.steps[1].data.sign.value.nonce = hashTypedData({...a,message:a.value});
}

test("Relay settlement IDs and refund currencies match observed routes independently of the registry", () => {
  for (const [chainId, destination, refundCurrency] of [
    [56, "bnb", zeroAddress],
    [480, "worldchain", zeroAddress],
    [9745, "plasma", "0x2d661c89d812261039af9764eceaaee884f5f67f"],
    [99901, "elysium", "0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65"],
  ] as const) {
    const quote = structuredClone(q);
    quote.details.currencyOut.currency.chainId = chainId;
    const { output, inputs } = quote.protocol.v2.orderData;
    const refund = inputs[0].refunds[1];
    output.chainId = refund.chainId = destination;
    refund.currency = refundCurrency;
    rehashOrder(quote);
    const request = { ...intent, chainId };
    assert.equal(verifyRelayQuote(quote, request, now).amount, 531371n);

    if (chainId === 56 || chainId === 480) {
      output.chainId = refund.chainId = chainId === 56 ? "bsc" : "world-chain";
    } else {
      // A valid USDC refund on the other chain must still be rejected.
      refund.currency = chainId === 9745
        ? "0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65"
        : "0x2d661c89d812261039af9764eceaaee884f5f67f";
    }
    rehashOrder(quote);
    assert.throws(() => verifyRelayQuote(quote, request, now), /Unverified refill/);
  }
});

test("each supported mainnet binds the signed output and refund to its own native asset", () => {
  for (const chain of MAINNET_CHAIN_REGISTRY) {
    const { chainId } = chain;
    const destination = refillDestination(chainId);
    if ([4217, 8453].includes(chainId)) {
      assert.equal(destination, undefined);
      continue;
    }
    assert.ok(destination, chain.name);
    assert.notEqual(chain.hasNativeToken, false);
    assert.equal(chain.nativeCurrency.decimals, 18);
    const wei = chain.nativeCurrency.symbol === "ETH" ? intent.wei : "3141592653589793238";
    const quote = JSON.parse(JSON.stringify(q).replaceAll(intent.wei, wei));
    quote.details.currencyOut.currency.chainId = chainId;
    const v = quote.protocol.v2;
    v.orderData.output.chainId = v.orderData.inputs[0].refunds[1].chainId = destination;
    if (chainId === 5000 || chainId === 59144) {
      v.orderData.output.extraData = v.orderData.inputs[0].refunds[1].extraData =
        padHex("0x6328ea02d28131e58b28e55c6258258a30d90e05");
    }
    rehashOrder(quote);
    const exact = {...intent,chainId,wei};
    assert.equal(verifyRelayQuote(quote,exact,now).fee,31371n);
    v.orderData.inputs[0].refunds[1].chainId = "base";
    assert.throws(() => verifyRelayQuote(quote,exact,now));
  }
  assert.equal(validRefillAmount(31337,"123"),false);
  assert.equal(validRefillAmount(1,"10000000000000000"),true);
});

test("coverage reserves the transfer and checks the maximum fee in native units",()=>{
  const gas = {gasLimit:"21000",maxFeePerGas:"2"};
  assert.equal(refillCoverage(10n,10n,42000n,gas),undefined);
  assert.match(refillCoverage(10n,11n,50000n,gas)!,/transfer/);
  assert.match(refillCoverage(10n,10n,41999n,gas)!,/too small/);
  assert.equal(refillCoverage(42010n,10n,1n,gas),undefined);
});

test("group coverage reserves all inner transfers and charges authorization once",()=>{
  const estimate={gasLimit:"100000",maxFeePerGas:"2",maxPriorityFeePerGas:"1"} as any;
  const total=groupValue([{value:"0x10"},{value:"24"},{}]);
  assert.equal(total,40n);
  assert.throws(()=>groupValue([{value:"-1"}]));
  assert.equal(groupGas([estimate,estimate],8453,true),null);
  assert.equal(groupGas([estimate],8453,false)?.gasLimit,"100000");
  const authorizing=groupGas([estimate],8453,true)!;
  assert.equal(authorizing.gasLimit,"150000");
  assert.match(refillCoverage(39n,total,300001n,authorizing)!,/transfer/);
  assert.match(refillCoverage(40n,total,299999n,authorizing)!,/small/);
  assert.equal(refillCoverage(40n,total,300000n,authorizing),undefined);
});

test("sequential gas coverage reserves every leg at its own maximum fee",()=>{
  const group:any={kind:"swap",sequential:true,entries:[{},{}]};
  const a:any={gasLimit:"40000",maxFeePerGas:"2",maxPriorityFeePerGas:"1"};
  const b={...a,gasLimit:"100000",maxFeePerGas:"5"};
  assert.equal(reviewGas(group,[a],8453),null);
  assert.equal(reviewGas({...group,delegation:{}},[a,b],8453),null);
  assert.equal(reviewGas(group,[{...a,maxFeePerGas:"-1"},b],8453),null);
  const gas=reviewGas(group,[a,b],8453)!;
  assert.equal(maximumGasCost(gas),580000n);
  assert.match(refillCoverage(10n,10n,579999n,gas,maximumGasCost(gas))!,/too small/);
});

test("gas shortfall rounds up to cents and reserves transfer value",async()=>{
  const {sizeRefill}=await import("../../src/chrome/gasTank/refillReview");
  assert.equal(sizeRefill("1.00",2000,100n,0n,1n).usd,"1.00");
  assert.deepEqual(sizeRefill("0.50",2000,100n,100n,2000000000000001n),{usd:"4.01",wei:"2005000000000000"});
  assert.throws(()=>sizeRefill("1.00",2000,2n,3n,100n),/transfer/);
});

test("Relay minimum errors explain the failed retry without echoing provider text", async t => {
  const { relayQuote } = await import("../../src/chrome/gasTank/relay");
  const { tankError } = await import("../../src/chrome/gasTank/errors");
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  for (const [status, code, expected] of [
    [422, "AMOUNT_TOO_LOW", /couldn’t quote a larger refill/],
    [422, "OTHER", /couldn’t quote/],
    [429, "AMOUNT_TOO_LOW", /Too many quote requests/],
  ] as const) {
    globalThis.fetch = async () => Response.json({ errorCode: code, message: "provider text" }, {status});
    await assert.rejects(relayQuote(intent), error => {
      const message = tankError(error, "fallback");
      assert.match(message, expected);
      assert.doesNotMatch(message, /provider text/);
      return true;
    });
  }
});

test("custom refill minimums preserve legacy choices and size quotes in whole cents", async t => {
  const { createChromeStorageHarness } = await import("../helpers/chromeStorageHarness");
  const storage = createChromeStorageHarness({});
  t.after(() => storage.restore());
  const { refillSize, saveRefillSize } = await import("../../src/chrome/gasTank/refillPreference");
  const { sizeRefill } = await import("../../src/chrome/gasTank/refillReview");
  assert.equal(await refillSize(), "0.50");
  await chrome.storage.local.set({ gasTankSmallRefill: false });
  assert.equal(await refillSize(), "1.00");
  await chrome.storage.local.set({ gasTankSmallRefill: true });
  assert.equal(await refillSize(), "0.50");
  await chrome.storage.local.set({ gasTankRefillUsd: "0.01" });
  assert.equal(await refillSize(), "0.10");
  assert.equal(await saveRefillSize(".1"), "0.10");
  assert.equal(refillUnits(await refillSize()), 100000n);
  assert.equal(await saveRefillSize("002.5"), "2.50");
  for (const invalid of ["", ".", "0", "0.00", ".01", "0.09", "000.09", "1.001", "-3", "2e1", "1,25"]) {
    await assert.rejects(saveRefillSize(invalid), /Invalid refill/);
  }
  const minimum = await refillSize();
  assert.equal(minimum, "2.50");
  assert.deepEqual(sizeRefill(minimum, 2000, 0n, 0n, 1n), {usd:"2.50", wei:"1250000000000000"});
  assert.equal(sizeRefill(minimum, 2000, 0n, 0n, 2000000000000001n).usd, "4.01");
  await saveRefillSize("1.00");
  assert.equal(await refillSize(), "1.00");
});

test("cross-chain address casing preserves the order, refunds and both authorizations", () => {
  const order = q.protocol.v2.orderData;
  assert.notEqual(order.inputs[0].refunds[0].recipient, q.details.sender);
  assert.notEqual(order.output.payments[0].recipient, q.details.recipient);
  const checked = verifyRelayQuote(q, intent, now);
  for (const format of [getAddress, (s:string) => s.toLowerCase()]) {
    const alternate = JSON.parse(JSON.stringify(q, (_, value) =>
      typeof value === "string" && /^0x[0-9a-f]{40}$/i.test(value) ? format(value) : value));
    assert.deepEqual(verifyRelayQuote(alternate, intent, now), checked);
    alternate.protocol.v2.orderData.inputs[0].refunds[1].recipient = intent.tank;
    assert.throws(() => verifyRelayQuote(alternate, intent, now), /Unverified refill/);
  }
  for (const from of [intent.recipient, intent.tank.slice(0, -1), intent.tank + "00", null]) {
    const invalid = structuredClone(q);
    Object.assign(invalid.steps[0].data.sign.value.funding![0], {from});
    assert.throws(() => verifyRelayQuote(invalid, intent, now), /Unverified refill/);
  }
});
