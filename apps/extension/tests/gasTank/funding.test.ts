import assert from "node:assert/strict";
import test from "node:test";
import { decodeFunctionData, erc20Abi, padHex, toEventSelector, toHex } from "viem";
import { BASE_USDC_ADDRESS as usdc } from "@walletchan/shared/contracts";
import { BUNGEE_NATIVE_TOKEN } from "@walletchan/shared/bungee";
import { fundingRoute } from "../../src/chrome/gasTank/fundingRoute";
import { tankCredit } from "../../src/chrome/gasTank/fundingProof";

const sender = "0xa7be5d390c714637AF25C0b1A819bBc0384f1D29";
const receiver = "0x74Ec2c8A6094bD732f5Ae413fd804B7558c329bE";
const router = "0xF42B70Ed731b64Acd0E91672BCB829Dfc813a826";
const tank = { address: receiver, accountId: "a", group: "s", index: 0, epoch: "e" } as const;
const input = { chainId: 8453, token: usdc, amount: "1234567", symbol: "USDC", slippageBps: 100 };
const transfer = (to: typeof receiver | typeof sender) => ({
  address: usdc, topics: [toEventSelector("Transfer(address,address,uint256)"), padHex(sender), padHex(to)],
  data: toHex(1000000n, { size: 32 }),
});
test("direct funding encodes the exact USDC transfer to the tank with no provider", async () => {
  const route = await fundingRoute(input, sender, tank, {} as never);
  assert.equal(route.entries.length, 1);
  assert.equal(route.entries[0].tx.to, usdc);
  const call = decodeFunctionData({abi: erc20Abi, data: route.entries[0].tx.data as `0x${string}`});
  assert.equal(call.functionName, "transfer");
  assert.deepEqual(call.args, [receiver, 1234567n]);
  assert.equal(route.entries[0].tx.from, sender);
  await assert.rejects(fundingRoute(input, receiver, tank));
  for (const amount of ["0", "-1", "1e6", "1.2"]) await assert.rejects(fundingRoute({...input, amount}, sender, tank));
});

for (const bridge of [false, true]) test((bridge ? "Socket" : "0x") + " pins payer, receiver and output across requotes", async () => {
  const chainId = bridge ? 1 : 8453;
  const sell = {...input, chainId, token: "native", symbol: "ETH", decimals:18};
  let beneficiary: typeof receiver | typeof sender = receiver;
  let bought = usdc as string;
  let minimum = "990000";
  let supported = true;
  const reviewExpiresAt = Date.now() + 24000;
  let seen = 0;
  const tx = { to: router, value: sell.amount, data: "0x12345678" + receiver.slice(2), chainId };
  const deps = {
    fetchSwapQuote: async (params: any) => {
      seen++;
      assert.equal(params.taker, sender);
      assert.equal(params.recipient, receiver);
      assert.equal(params.buyToken, usdc);
      return { ...params, reviewExpiresAt, transaction: tx, buyToken: bought, buyAmount: "1000000", minBuyAmount: minimum, liquidityAvailable: true };
    },
    fetchBridgeQuote: async (params: any) => {
      seen++;
      assert.equal(params.userAddress, sender);
      assert.equal(params.receiverAddress, receiver);
      assert.equal(params.destinationChainId, 8453);
      assert.equal(params.outputToken, usdc);
      return {success: true, result: {input: {amount: sell.amount, token: {address: BUNGEE_NATIVE_TOKEN}},
        manualRoutes: ["Stargate", "Across"].map(name => ({routeDetails:{name}, txData:tx, quoteId:name,
          output:{amount:"1000000", minAmountOut:minimum,token:{address:bought,chainId:8453}}}))}};
    },
    runEthSimulateV1Calls: async () => supported ? {callResults: [{status: "0x1",
      logs: [transfer(beneficiary)]}]} : null,
  } as unknown as NonNullable<Parameters<typeof fundingRoute>[3]>;
  const run = () => fundingRoute(sell, sender, tank, deps);
  const q = await run();
  if (!bridge) assert.equal(q.entries.at(-1)?.reviewExpiresAt, reviewExpiresAt);
  assert.equal(q.entries.at(-1)?.swapMeta?.tankFunding?.recipient, receiver);
  if (bridge) {
    assert.equal(q.entries.at(-1)?.bridge?.receiverAddress, receiver);
    assert.equal(q.entries.at(-1)?.bridge?.requestHash, "Stargate");
    assert.deepEqual(q.entries.at(-1)?.swapMeta?.tankFunding?.input,{token:"native",decimals:18,amount:sell.amount});
  }
  beneficiary = sender;
  if (bridge) assert.equal((await run()).kind,"bridge");
  else await assert.rejects(run());
  assert.equal(seen, 2);
  beneficiary = receiver;
  bought = sender;
  await assert.rejects(run());
  bought = usdc;
  minimum = "1";
  await assert.rejects(run());
  minimum = "990000";
  supported = false;
  assert.equal((await run()).kind,bridge ? "bridge" : "swap");
});

test("settlement ignores unrelated senders, tokens and receipt transfers back out", () => {
  const log = transfer(receiver);
  assert.equal(tankCredit([log, transfer(sender), {...log, address: router}], receiver, sender), 1000000n);
  assert.equal(tankCredit([log], receiver, router), 0n);
  assert.equal(tankCredit([log, {...log, topics: [log.topics[0], padHex(receiver), padHex(sender)]}], receiver), 0n);
});

test("a swap must debit exactly the selected ERC-20 even when the tank receives enough USDC", async () => {
  let debit=1234567n;
  const sell={...input,token:router,symbol:"TOKEN"};
  const deps={
    fetchSwapQuote:async (params:object)=>({...params,liquidityAvailable:true,buyAmount:"1000000",minBuyAmount:"990000",
      transaction:{to:router,data:"0x12345678",value:"0"}}),
    runEthSimulateV1Calls:async()=>({callResults:[{status:"0x1",logs:[transfer(receiver),
      {...transfer(receiver),address:router,data:toHex(debit,{size:32})}]}]}),
  } as unknown as NonNullable<Parameters<typeof fundingRoute>[3]>;
  assert.equal((await fundingRoute(sell,sender,tank,deps)).kind,"swap");
  for (debit of [0n,1234566n,1234568n]) await assert.rejects(fundingRoute(sell,sender,tank,deps));
});

test("Arbitrum USDC approval keeps its token logo and the batch keeps the tank and bridge identity", async () => {
  const { groupHistoryMetadata } = await import("../../src/chrome/transactions/swaps/historyMetadata");
  const { USDC_LOGO_URL } = await import("../../src/constants/externalUrls");
  const token = "0xaf88d065e77c8cc2239327c5edb3a432268e5831";
  const sell = {...input, chainId:42161, token, amount:"2000000", decimals:6};
  const route = await fundingRoute(sell,sender,tank,{
    fetchBridgeQuote: async () => ({success:true,result:{input:{amount:sell.amount, token:{address:token}},
      manualRoutes:[{quoteId:"quote",txData:{to:router,value:"0x0",data:"0x12345678",chainId:42161},
        approvalData:{tokenAddress:token,spenderAddress:router,amount:sell.amount,userAddress:sender},
        output:{amount:"1999000",token:{address:usdc,chainId:8453}}}]}}),
  } as never);
  assert.equal(route.entries.length,2);
  assert.equal(route.entries[0].favicon,USDC_LOGO_URL);
  assert.equal(route.entries[0].origin,"Approve USDC");
  assert.equal(route.entries[0].swapMeta,undefined);
  const group = groupHistoryMetadata(route.entries);
  assert.equal(group.origin,"Gas Tank top up");
  assert.equal(group.bridge?.receiverAddress,receiver);
  assert.equal(group.swapMeta?.tankFunding?.recipient,receiver);
  assert.equal(group.bridge?.requestHash,"quote");
});
