import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

test("paused vault returns zero fields, preserves prices and blocks sponsorship", async (t) => {
  const previousMetrics = process.env.WCHAN_VAULT_METRICS_URL;
  delete process.env.WCHAN_VAULT_METRICS_URL;
  const previous = process.env.NEXT_PUBLIC_WCHAN_VAULT_INDEXER_ENABLED;
  process.env.NEXT_PUBLIC_WCHAN_VAULT_INDEXER_ENABLED = "false";
  t.after(() => {
    if (previousMetrics !== undefined) process.env.WCHAN_VAULT_METRICS_URL = previousMetrics;
    if (previous === undefined) delete process.env.NEXT_PUBLIC_WCHAN_VAULT_INDEXER_ENABLED;
    else process.env.NEXT_PUBLIC_WCHAN_VAULT_INDEXER_ENABLED = previous;
  });
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    return Response.json(url.includes("coingecko.com")
      ? { ethereum: { usd: 2000 } }
      : { data: { attributes: { base_token_price_usd: "0.001" } } });
  });
  const vault = await import("../app/api/vault-data/route");
  const premium = await import("../app/api/premium-status/route");
  const sponsored = await import("../app/api/sponsored-transfer/route");
  const response = await vault.GET();
  assert.equal(response.status, 200);
  const { updatedAt, ...data } = await response.json();
  assert.ok(updatedAt > 0);
  assert.deepEqual(data, {
    totalApy: 0, wchanApy: 0, wethApy: 0, totalStaked: "0", tvlUsd: 0,
    sharePrice: "0", ethPriceUsd: 2000, wchanPriceUsd: 0.001, wchanMarketCapUsd: 0,
  });
  const address = "0x" + "1".repeat(40);
  const status = await premium.GET(new NextRequest("https://example.org/?address=" + address));
  assert.equal(status.status, 200);
  assert.deepEqual(await status.json(), {
    balance: "0", isPremium: false, sponsoredTransfersEnabled: false,
  });
  assert.equal((await premium.GET(new NextRequest("https://example.org"))).status, 400);
  const disabled = await sponsored.POST(new NextRequest("https://example.org", { method: "POST" }));
  assert.equal(disabled.status, 503);
  assert.equal(requests.length, 2);
});
