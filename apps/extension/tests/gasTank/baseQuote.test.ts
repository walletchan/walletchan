import assert from "node:assert/strict";
import test from "node:test";
import { decodeFunctionData, encodeFunctionData, parseAbi, erc20Abi, getAddress, zeroAddress } from "viem";
import { verifyBaseQuote } from "../../src/chrome/gasTank/baseQuote";
import q from "./baseQuote.json";

const now = 1798134218000;
const intent = {chainId:8453, usd:"0.50", wei:q.details.currencyOut.amount,
  tank:getAddress(q.details.sender), recipient:getAddress(q.details.recipient)} as const;

test("Base builds an exact approval and binds the Permit2 witness to the tank and native payout",()=>{
  const verified = verifyBaseQuote(q,intent,now);
  const [approval,swap] = verified.calls("0x1234");
  const decoded = decodeFunctionData({abi:erc20Abi,data:approval.data!});
  assert.equal(decoded.functionName,"approve");
  assert.deepEqual(decoded.args,[verified.permit.domain.verifyingContract,507628n]);
  assert.equal(swap.to,verified.permit.message.spender);
  assert.equal(swap.data!.slice(0,10),"0x0a2b8f36");
  const payout = verified.permit.message.witness.call3Values[2].callData;
  assert.equal(BigInt("0x"+payout.slice(10,74)),BigInt(intent.wei));
  assert.equal(payout.slice(98,138),intent.recipient.toLowerCase().slice(2));
  for (const mutate of [
    (v:any)=>v.permitted[0].amount="999999",
    (v:any)=>v.spender=zeroAddress,
    (v:any)=>v.witness.refundTo=intent.tank,
    (v:any)=>v.witness.relayer=intent.recipient,
    (v:any)=>v.witness.call3Values[0].callData+="00",
    (v:any)=>v.witness.call3Values[1].target=zeroAddress,
    (v:any)=>v.witness.call3Values[1].callData="0x01",
    (v:any)=>v.witness.call3Values[1].value="1",
    (v:any)=>v.witness.call3Values[2].allowFailure=true,
    (v:any)=>v.witness.call3Values.push({}),
  ]) {
    const changed=structuredClone(q);
    mutate(changed.steps[1].data!.sign.value);
    assert.throws(()=>verifyBaseQuote(changed,intent,now));
  }
  assert.throws(()=>verifyBaseQuote(q,intent,now+600000));
  assert.throws(()=>verifyBaseQuote(q,{...intent,chainId:1},now));
});

test("Relay can use a new router with a matching exact approval and price improvement",()=>{
  const changed=structuredClone(q);
  const calls=changed.steps[1].data!.sign.value.witness.call3Values;
  calls[1].target="0xF42B70Ed731b64Acd0E91672BCB829Dfc813a826";
  calls[1].callData="0x12345678";
  assert.throws(()=>verifyBaseQuote(changed,intent,now));
  calls[0].callData=encodeFunctionData({abi:erc20Abi,functionName:"approve",
    args:[getAddress(calls[1].target),BigInt(q.details.currencyIn.amount)]});
  const result=verifyBaseQuote(changed,{...intent,usd:"0.51"},now);
  assert.ok(result.fee < 0n);
  assert.equal(result.permit.message.witness.call3Values[1].callData,calls[1].callData);
});

test("Base accepts mixed Permit2 address casing but rejects a different recipient", () => {
  const mixed = structuredClone(q);
  const witness = mixed.steps[1].data!.sign.value.witness;
  assert.notEqual(witness.relayer, mixed.details.sender);
  assert.notEqual(witness.refundTo, mixed.details.recipient);
  const original = verifyBaseQuote(mixed, intent, now);
  mixed.details.sender = intent.tank;
  mixed.details.recipient = intent.recipient;
  mixed.details.currencyIn.currency.address = getAddress(mixed.details.currencyIn.currency.address);
  witness.relayer = intent.tank.toLowerCase();
  witness.refundTo = witness.nftRecipient = intent.recipient.toLowerCase();
  const alternate = verifyBaseQuote(mixed, intent, now);
  assert.deepEqual(alternate.permit, original.permit);
  assert.deepEqual(alternate.calls("0x1234"), original.calls("0x1234"));
  witness.nftRecipient = intent.tank;
  assert.throws(() => verifyBaseQuote(mixed, intent, now), /Unverified Base refill/);
});
