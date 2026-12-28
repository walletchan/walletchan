import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { resolveFeeBps } from "../app/api/swap/feeResolver";

const owner = "0x1234567890123456789012345678901234567890";
const native = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const primary = "https://rpc.invalid";
process.env.BASE_RPC_URL = primary;
process.env.SWAP_FEE_RECIPIENT = owner;
process.env.BUNGEE_FEE_RECIPIENT = owner;
process.env.ZEROX_API_KEY = "fixture";

function balance(tokens: bigint) {
  return Response.json({ result: "0x" + (tokens * 10n ** 18n).toString(16).padStart(64, "0") });
}

test("swap price, executable quote and bridge apply verified tiers, including legacy clients", async t => {
  const price = await import("../app/api/swap/price/route");
  const quote = await import("../app/api/swap/quote/route");
  const bridge = await import("../app/api/bridge/quote/route");
  let tokens = 0n;
  let reads = 0;
  let offline = false;
  const requests: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (offline && (url === primary || url === "https://mainnet.base.org")) throw Error("offline");
    if (url === primary) {
      reads++;
      const body = JSON.parse(String(init.body));
      assert.equal(body.method, "eth_call");
      assert.ok(body.params[0].data.endsWith(owner.slice(2)));
      assert.equal(init.cache, "no-store");
      return balance(tokens);
    }
    requests.push(new URL(url));
    return Response.json({ success: true, result: { routes: [] } });
  });
  const swap = "chainId=8453&taker=" + owner + "&sellToken=" + native + "&buyToken=" + usdc + "&sellAmount=10000";
  const cross = "originChainId=8453&destinationChainId=1&userAddress=" + owner + "&inputToken=" + native + "&outputToken=" + native + "&inputAmount=10000";
  for (const [amount, hint, tier, bps] of [
    [0n, "rookie", "rookie", "40"],
    [0n, "god-tier", "rookie", "40"],
    [50_000_000n, "rookie", "elite", "30"],
    [50_000_000n, "", "elite", "30"],
    [500_000_000n, "elite", "legend", "20"],
    [1_000_000_000n, "god-tier", "god-tier", "0"],
  ] as const) {
    tokens = amount;
    for (const endpoint of [price, quote, bridge]) {
      const before = reads;
      const query = endpoint === bridge ? cross : swap;
      const req = new NextRequest("http://localhost/?" + query + (hint ? "&feeTier=" + hint : ""));
      const response = await endpoint.GET(req);
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.equal(data.feeTier, tier);
      assert.ok(!data.feeTierFallback);
      assert.equal(data.feeBps, bps);
      assert.equal(data.isPremiumFee, tier !== "rookie");
      assert.equal(reads - before, 1);
      const params = requests.pop()!.searchParams;
      assert.equal(params.get(endpoint === bridge ? "feeBps" : "swapFeeBps"), bps === "0" ? null : bps);
      assert.equal(params.has(endpoint === bridge ? "feeTakerAddress" : "swapFeeRecipient"), bps !== "0");
      assert.equal(params.has("swapFeeToken"), endpoint !== bridge && bps !== "0");
    }
  }
  offline = true;
  for (const endpoint of [price, quote, bridge]) {
    const query = endpoint === bridge ? cross : swap;
    const response = await endpoint.GET(new NextRequest("http://localhost/?" + query));
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.feeTierFallback, true);
    assert.equal(data.feeBps, "40");
    assert.equal(data.isPremiumFee, false);
    assert.equal(requests.pop()!.searchParams.get(endpoint === bridge ? "feeBps" : "swapFeeBps"), "40");
  }
});

test("malformed RPC data triggers public fallback and double failure flags the Rookie fallback", async t => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    return calls.length === 2 ? balance(500_000_000n) : Response.json({ result: "0x" });
  });
  assert.equal((await resolveFeeBps(owner))?.feeBps, "20");
  assert.deepEqual(calls, [primary, "https://mainnet.base.org"]);
  const fallback = await resolveFeeBps(owner);
  assert.equal(fallback.feeTierFallback, true);
  assert.equal(fallback.feeBps, "40");
  assert.equal(fallback.feeTier, "rookie");
  assert.equal(calls.length, 4);
});

test("bridge fees are normalized per route only for the configured wallet and tier", async t => {
  const bridge = await import("../app/api/bridge/quote/route");
  const input = { amount: "100000", token: { address: native, chainId: 8453 } };
  const output = { amount: "99750", minAmountOut: "99250", token: { address: native, chainId: 1 } };
  const fee = { feeAmount: "200", feeBps: 20, feeToken: input.token, feeTakerAddress: owner };
  const routes = [fee, { ...fee, feeToken: output.token, feeAmount: "199" },
    { ...fee, feeTakerAddress: usdc }, { ...fee, feeBps: 40 }, { ...fee, feeAmount: "bad" }, null]
    .map(feeDetails => ({ output, routeDetails: { feeDetails }, txData: { object: { to: owner, data: "0x1234" } } }));
  t.mock.method(globalThis, "fetch", async (url: string) => url === primary
    ? balance(500_000_000n) : Response.json({ result: { input, routes } }));
  const response = await bridge.GET(new NextRequest("http://localhost/?" + new URLSearchParams({
    originChainId: "8453", destinationChainId: "1", userAddress: owner,
    inputToken: native, outputToken: native, inputAmount: input.amount,
  })));
  const { result } = await response.json();
  assert.deepEqual(result.manualRoutes.map((route: { walletFee: unknown }) => route.walletFee), [
    { amount: "200", token: native, chainId: 8453 }, { amount: "199", token: native, chainId: 1 },
    null, null, null, null,
  ]);
  assert.deepEqual(result.manualRoutes[0].output, output);
  assert.deepEqual(result.manualRoutes[0].socketRoute, routes[0]);
});
