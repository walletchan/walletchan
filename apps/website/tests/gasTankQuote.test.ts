import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/gas-tank/quote/route";

test("Relay proxy only quotes the supported exact-output refill and keeps the key server-side", async t => {
  const old = process.env.RELAY_API_KEY;
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
    if (old === undefined) delete process.env.RELAY_API_KEY;
    else process.env.RELAY_API_KEY = old;
  });
  process.env.RELAY_API_KEY = "test-only";
  let calls = 0;
  const input = {user:"0xa7be5d390c714637AF25C0b1A819bBc0384f1D29",recipient:"0x74Ec2c8A6094bD732f5Ae413fd804B7558c329bE",amount:"316000000000000",destinationChainId:42161};
  const call = (overrides:object) => POST(new Request("https://test.invalid/api/gas-tank/quote", {
    method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({...input,...overrides})}));
  globalThis.fetch = async(url,init)=>{
    calls++;
    assert.equal(url,"https://api.relay.link/quote/v3");
    assert.equal(init?.redirect,"error");
    assert.equal(new Headers(init?.headers).get("x-api-key"),"test-only");
    const body=JSON.parse(String(init?.body));
    assert.equal(body.refundTo,input.user);
    assert.equal(body.recipient,input.recipient);
    assert.equal(body.slippageTolerance,"50");
    assert.equal(body.tradeType,"EXACT_OUTPUT");
    assert.equal(body.originChainId,8453);
    assert.equal(body.includeProtocolData,true);
    assert.ok(!("includedSwapSources" in body));
    assert.ok(!("useRouteRacing" in body));
    assert.equal(body.destinationCurrency,"0x"+"00".repeat(20));
    return Response.json({ok:true});
  };
  for(const bad of [{user:"bad"},{recipient:input.user},{recipient:input.user.toLowerCase()},{amount:"0"},{amount:100},{destinationChainId:31337},{destinationChainId:"1"},
    {includedSwapSources:["other"]},{useRouteRacing:true},{refundTo:input.recipient},{txs:[]},{url:"https://test.invalid"},{amount:"1".repeat(79)}])
    assert.equal((await call(bad)).status,400);
  assert.deepEqual(await (await call({})).json(),{ok:true});
  for (const destinationChainId of [8453,1,10,137,43114,143])
    assert.equal((await call({destinationChainId,amount:destinationChainId===137?"5000000000000000000":destinationChainId===1?"20000000000000000":input.amount})).status,200);
  assert.equal(calls,7);
  for (const code of ["AMOUNT_TOO_LOW", "OTHER"]) {
    globalThis.fetch = async () => Response.json({errorCode:code, message:"private details"}, {status:400});
    const response = await call({});
    assert.equal(response.status, code === "AMOUNT_TOO_LOW" ? 422 : 502);
    assert.deepEqual(await response.json(), code === "AMOUNT_TOO_LOW"
      ? {errorCode:code} : {error:"Refill unavailable"});
  }
});
