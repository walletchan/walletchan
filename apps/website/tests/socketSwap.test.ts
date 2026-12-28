import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

const expiresAt = Math.floor(Date.now() / 1000) + 180;
const user = "0x1111111111111111111111111111111111111111";
const receiver = "0x2222222222222222222222222222222222222222";
const spender = "0x3333333333333333333333333333333333333333";
const native = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
const usdc = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
process.env.SOCKET_API_URL = "https://socket.invalid";
process.env.BASE_RPC_URL = "https://rpc.invalid";
process.env.SWAP_FEE_RECIPIENT = receiver;
process.env.ZEROX_API_KEY = "fixture";

function fixture(sell = usdc, buy = native) {
  const route = {
    userOp: "tx", expiresAt,
    output: { token: { address: buy, chainId: 1 }, amount: "10000", minAmountOut: "9950" },
    routeDetails: {
      dexDetails: { protocol: { displayName: "Fynd" } },
      feeDetails: {
        feeTakerAddress: receiver, feeBps: 40, feeAmount: "400000", feeToken: { address: sell },
      },
    },
    approval: sell === native ? null : {
      spenderAddress: spender, userAddress: user, tokenAddress: sell, amount: "100000000",
    },
    txData: { kind: "evm_tx", object: {
      chainId: 1, to: spender, data: "0x12345678", value: sell === native ? "100000000" : "0",
    } },
    gasFee: { gasLimit: 100000, gasPrice: "2", estimatedFee: "200000" },
  };
  return { success: true, result: {
    originChainId: 1, destinationChainId: 1, userAddress: user, receiverAddress: receiver,
    input: { token: { address: sell }, amount: "100000000" }, routes: [route],
  } };
}

function request(sell = usdc, buy = native) {
  return new NextRequest("http://localhost/?" + new URLSearchParams({
    chainId: "1", sellToken: sell, buyToken: buy, sellAmount: "100000000",
    taker: user, recipient: receiver, slippageBps: "50",
  }));
}

test("Socket prices and firm swaps preserve tier, recipient, minimum, gas and exact approval", async t => {
  const { handleSwap } = await import("../app/api/swap/handleSwap");
  const requests: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === process.env.BASE_RPC_URL) return Response.json({ result: "0x" + "0".repeat(64) });
    requests.push(new URL(url));
    const payload = fixture();
    const route = payload.result.routes[0];
    payload.result.routes.unshift({ ...route, expiresAt: 1 });
    return Response.json(payload);
  });
  for (const endpoint of ["price", "quote"] as const) {
    const data = await (await handleSwap(request(), endpoint)).json();
    assert.equal(data.routeSource, "socket");
    assert.equal(data.reviewExpiresAt, expiresAt * 1000 - 10_000);
    assert.equal(data.minBuyAmount, "9950");
    assert.equal(data.gas, "100000");
    assert.equal(data.totalNetworkFee, "200000");
    assert.equal(data.issues.allowance.spender, spender);
    assert.equal(data.fees.integratorFee.amount, "400000");
    assert.equal(data.fees.zeroExFee, undefined);
    assert.equal(data.transaction?.data, endpoint === "price" ? undefined : "0x12345678");
  }
  assert.equal(requests.length, 2);
  for (const url of requests) {
    assert.equal(url.host, "socket.invalid");
    assert.equal(url.searchParams.get("receiverAddress"), receiver);
    assert.equal(url.searchParams.get("slippage"), "0.5");
    assert.equal(url.searchParams.get("feeBps"), "40");
    assert.equal(url.searchParams.get("feeTakerAddress"), receiver);
    assert.equal(url.searchParams.get("destinationChainId"), "1");
  }
});

test("Base ETH to USDC accepts Socket's gross slippage floor minus the output fee, never less", async t => {
  const { handleSwap } = await import("../app/api/swap/handleSwap");
  const baseUsdc = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  const sellAmount = "50000000000000000";
  const params = new URLSearchParams({
    chainId: "8453", taker: user, sellToken: native, buyToken: baseUsdc, sellAmount, slippageBps: "100",
  });
  const payload = fixture(native, baseUsdc);
  const { result } = payload;
  result.originChainId = result.destinationChainId = 8453;
  result.receiverAddress = user;
  result.input.amount = sellAmount;
  const route = result.routes[0];
  Object.assign(route.txData.object, { chainId: 8453, value: sellAmount });
  route.output.token.chainId = 8453;
  route.output.amount = "99600000";
  route.output.minAmountOut = "98600000";
  const fee = route.routeDetails.feeDetails;
  fee.feeToken.address = baseUsdc.toLowerCase();
  const calls: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === process.env.BASE_RPC_URL) return Response.json({ result: "0x" + "0".repeat(64) });
    const upstream = new URL(url);
    calls.push(upstream);
    return Response.json(upstream.host === "socket.invalid" ? payload : { buyAmount: "123" });
  });
  const fetchSwap = async (endpoint: "price" | "quote") => {
    calls.length = 0;
    return (await handleSwap(new NextRequest("http://localhost/?" + params), endpoint)).json();
  };
  for (const endpoint of ["price", "quote"] as const) {
    const data = await fetchSwap(endpoint);
    assert.equal(data.routeSource, "socket");
    assert.equal(data.buyAmount, "99600000");
    assert.equal(data.minBuyAmount, "98600000");
    assert.equal(data.fees.integratorFee.amount, "400000");
    assert.equal(data.fees.integratorFee.token, baseUsdc.toLowerCase());
    assert.equal(data.fees.zeroExFee, undefined);
    assert.equal(data.transaction?.value, endpoint === "quote" ? sellAmount : undefined);
    assert.deepEqual(calls.map(url => url.host), ["socket.invalid"]);
    assert.equal(calls[0].searchParams.get("slippage"), "1");
  }
  const expectFallback = async () => {
    assert.equal((await fetchSwap("quote")).buyAmount, "123");
    assert.deepEqual(calls.map(url => url.host), ["socket.invalid", "api.0x.org"]);
  };
  route.output.minAmountOut = "98599999";
  await expectFallback();
  fee.feeAmount = "500000";
  await expectFallback(); // An inflated fee must not lower the accepted minimum.
  fee.feeAmount = "400000";
  route.output.minAmountOut = "98600000";
  params.set("recipient", user);
  await expectFallback(); // Released Gas Tank clients enforce a net-output floor.
  params.delete("recipient");
  // Fractional micro-USDC rounds down at both the fee and slippage steps.
  route.output.amount = "15680158";
  route.output.minAmountOut = "15522726";
  fee.feeAmount = "62972";
  assert.equal((await fetchSwap("quote")).minBuyAmount, "15522726");
  fee.feeToken.address = native;
  await expectFallback(); // An input fee cannot reduce the output floor.
});

test("native God Tier swap has no approval or fee", async t => {
  const { handleSwap } = await import("../app/api/swap/handleSwap");
  const calls: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === process.env.BASE_RPC_URL) return Response.json({ result: "0x" + "f".repeat(64) });
    calls.push(new URL(url));
    const payload = fixture(native, usdc);
    Reflect.deleteProperty(payload.result.routes[0].routeDetails, "feeDetails");
    return Response.json(payload);
  });
  const data = await (await handleSwap(request(native, usdc), "quote")).json();
  assert.equal(data.transaction.value, "100000000");
  assert.equal(data.feeBps, "0");
  assert.deepEqual(data.fees, {});
  assert.deepEqual(data.issues, {});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.has("feeBps"), false);
});

test("failed or unsafe Socket quotes fall back once with the same 0x terms", async t => {
  const { handleSwap } = await import("../app/api/swap/handleSwap");
  const calls: URL[] = [];
  const payload = fixture();
  const r = payload.result.routes[0];
  for (const response of [
    () => { throw new Error("timeout"); },
    () => new Response(null, { status: 503 }),
    () => Response.json({ success: true, result: { routes: [] } }),
    () => Response.json({ ...payload, result: { ...payload.result, receiverAddress: user } }),
    () => Response.json({ ...payload, result: { ...payload.result, routes: [
      { ...r, expiresAt: Math.floor(Date.now() / 1000) + 60 },
      { ...r, txData: { ...r.txData, object: { ...r.txData.object, value: "1" } } },
      { ...r, approval: { ...r.approval, tokenAddress: native } },
      { ...r, output: { ...r.output, minAmountOut: "9000" } },
      { ...r, routeDetails: { ...r.routeDetails, feeDetails: null } },
    ] } }),
  ]) {
    calls.length = 0;
    const stub = t.mock.method(globalThis, "fetch", async (url: string) => {
      if (url === process.env.BASE_RPC_URL) return Response.json({ result: "0x" + "0".repeat(64) });
      calls.push(new URL(url));
      return calls.length === 1 ? response() : Response.json({ buyAmount: "123" });
    });
    const data = await (await handleSwap(request(), "quote")).json();
    stub.mock.restore();
    assert.equal(data.buyAmount, "123");
    assert.deepEqual(calls.map(url => url.host), ["socket.invalid", "api.0x.org"]);
    assert.equal(calls[1].searchParams.get("recipient"), receiver);
    assert.equal(calls[1].searchParams.get("swapFeeBps"), "40");
    assert.equal(calls[1].searchParams.get("slippageBps"), "50");
  }
});

test("v4.5.0 regular swaps receive a millisecond deadline while short recipient quotes use 0x", async t => {
  const { handleSwap } = await import("../app/api/swap/handleSwap");
  const calls: string[] = [];
  const expiry = Math.floor(Date.now() / 1000) + 58;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === process.env.BASE_RPC_URL) return Response.json({ result: "0x" + "0".repeat(64) });
    const { host, searchParams } = new URL(url);
    calls.push(host);
    if (host === "api.0x.org") return Response.json({ buyAmount: "123" });
    const payload = fixture(native, usdc);
    payload.result.receiverAddress = searchParams.get("receiverAddress")!;
    payload.result.routes[0].expiresAt = expiry;
    return Response.json(payload);
  });
  const regular = new URL(request(native, usdc).url);
  regular.searchParams.delete("recipient");
  const quote = await (await handleSwap(new NextRequest(regular), "quote")).json();
  assert.equal(quote.routeSource, "socket");
  assert.equal(quote.reviewExpiresAt, expiry * 1000 - 10_000);
  const rescue = await (await handleSwap(request(native, usdc), "quote")).json();
  assert.equal(rescue.buyAmount, "123");
  assert.deepEqual(calls, ["socket.invalid", "socket.invalid", "api.0x.org"]);
});
