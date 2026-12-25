import assert from "node:assert/strict";
import test from "node:test";
import { padHex, toEventSelector, toHex } from "viem";
import { retryInputs } from "../../src/chrome/history/refillRetry";
import { verifyBridgeRefund } from "../../src/chrome/gasTank/bridgeRefund";

const payer = "0xa7be5d390c714637AF25C0b1A819bBc0384f1D29", token = "0x74Ec2c8A6094bD732f5Ae413fd804B7558c329bE", router = "0xF42B70Ed731b64Acd0E91672BCB829Dfc813a826";
const hash = "0x"+"ab".repeat(32), source = "0x"+"cd".repeat(32), blockHash = "0x"+"ef".repeat(32);
const retry = { sell:"native",sellDecimals:18,amount:"1234567890123456789",buy:token,buyDecimals:6,slippageBps:30 };
const swap:any = {id:"swap",accountId:"a",accountType:"seedPhrase",chainId:42161,status:"failed",
  tx:{from:payer,data:"0xdeadbeef"},gasTank:{stage:"paused",destinationTxHash:hash},
  swapMeta:{sellTokenSymbol:"ETH",buyTokenSymbol:"USDC",refillRetry:retry}};

test("Retry restores exact editable swap or bridge inputs without replay material or a guessed balance",()=>{
  for (const destination of [42161,8453]) {
    const tx = destination === 42161 ? swap : {...swap,bridge:{destinationChainId:destination,receiverAddress:payer}};
    const result = retryInputs(tx,"a",payer)!;
    assert.equal(result.amount,"1.234567890123456789");
    assert.equal(result.sell.balance,"0");
    assert.equal(result.sell.chainId,42161);
    assert.equal(result.buyChainId,destination);
    assert.equal(result.buy.address,token);
    assert.equal(result.slippageBps,30);
    assert.doesNotMatch(JSON.stringify(result),/deadbeef|quote|calldata|signature/i);
  }
});
test("Retry requires a delivered refill, exact owner and a known unsent, single swap",()=>{
  for (const changes of [{accountId:"b"},{accountType:"ledger"},{txHash:hash},{broadcastUncertain:true},
    {gasTank:{stage:"paused"}},{status:"processing"},{swapMeta:{}},{bridge:{receiverAddress:router}},
    {swapMeta:{...swap.swapMeta,refillRetry:{...retry,amount:"0x44"}}},
    {swapMeta:{...swap.swapMeta,sellTokenSymbols:["ETH","USDT"]}}])
    assert.equal(retryInputs({...swap,...changes},"a",payer),undefined);
  assert.equal(retryInputs(swap,"a",router),undefined);
});
function transfer(from:string,to:string,value:bigint,address=token) {
  return {address,topics:[toEventSelector("Transfer(address,address,uint256)"),padHex(from as any),padHex(to as any)],data:toHex(value,{size:32})};
}
const bridge = {sourceChainId:42161,sourceTxHash:source,refundTxHash:hash};
const receipt = {transactionHash:hash,blockHash,status:"0x1",logs:[transfer(router,payer,12000000n),transfer(payer,router,30000n)]};
async function verify(responses:Record<string,unknown>={},native=false) {
  const input = {amount:"12000000",token:native?"native":token,decimals:native?18:6};
  const tx:any = {tx:{from:payer},txHash:source,chainId:42161,bridge,
    swapMeta:{sellTokenSymbol:native?"ETH":"USDC",tankFunding:{kind:"bridge",input}}};
  const replies:Record<string,unknown>={eth_chainId:"0xa4b1",eth_getTransactionReceipt:receipt,...responses};
  return verifyBridgeRefund(tx,"https://example.invalid",async (_,method,params)=>{
    assert.ok(method in replies,method);
    if(method !== "eth_chainId") assert.equal(params[0],hash);
    return replies[method];
  });
}
test("bridge refund uses the payer's net returned input token, excluding failed or unrelated receipts",async()=>{
  assert.deepEqual(await verify(),{amount:"11.97",hash,symbol:"USDC"});
  assert.equal(await verify({eth_chainId:"0x2105"}),undefined);
  for (const change of [{status:"0x0"},{transactionHash:source},{logs:[]},{logs:[transfer(router,payer,9n,router)]},
    {logs:[transfer(router,token,8n)]},{logs:[transfer(router,payer,12000001n)]}])
    assert.equal(await verify({eth_getTransactionReceipt:{...receipt,...change}}),undefined);
});
test("native refunds require direct value or successful call transfers without delegatecall double counting",async()=>{
  const tx = {hash,from:token,to:payer,blockHash,value:"0xf4240"};
  assert.equal((await verify({eth_getTransactionByHash:tx},true))?.amount,"0.000000000001");
  const call = {type:"CALL",from:router,to:payer,value:"0xf4240"};
  const trace = {type:"CALL",from:token,to:router,calls:[call,{...call,type:"DELEGATECALL"},{...call,error:"reverted"}]};
  const replies = {eth_getTransactionByHash:{...tx,to:router},debug_traceTransaction:trace};
  assert.equal((await verify(replies,true))?.amount,"0.000000000001");
  assert.equal(await verify({...replies,debug_traceTransaction:{...trace,error:"revert"}},true),undefined);
});
