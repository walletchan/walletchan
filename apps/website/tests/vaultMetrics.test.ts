import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

test("hourly metrics do not enable premium balances or sponsorship", async (t) => {
  const original = process.env;
  process.env = {
    ...original,
    NEXT_PUBLIC_WCHAN_VAULT_INDEXER_ENABLED: "false",
    WCHAN_VAULT_METRICS_URL: "https://vault.test/",
  };
  t.after(() => {
    process.env = original;
  });
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    if (url === "https://vault.test/apy?window=7d")
      return Response.json({
        block: "74545159",
        timestamp: 1798099407,
        wchanAPY: 4.5,
        wethPerShare: "1000000000",
        sharePrice: "2000000000000000000",
        secondsElapsed: 604800,
      });
    if (url === "https://vault.test/stats")
      return Response.json({ block: "74545159", totalStaked: "1000000000000000000" });
    return Response.json(
      url.includes("coingecko.com")
        ? { ethereum: { usd: 2000 } }
        : { data: { attributes: { base_token_price_usd: "0.001" } } },
    );
  });
  const vault = await import("../app/api/vault-data/route");
  const premium = await import("../app/api/premium-status/route");
  const sponsored = await import("../app/api/sponsored-transfer/route");
  const data = await (await vault.GET()).json();
  assert.ok(Math.abs(data.totalApy - (4.5 + (0.1 * 365) / 7)) < 1e-9);
  assert.equal(data.tvlUsd, 0.001);
  assert.deepEqual(data.snapshot, {
    timestamp: 1798099407,
    wethPerShare: "1000000000",
    wethPriced: true,
    tvlPriced: true,
  });
  const req = new NextRequest("https://example.org/?address=0x" + "1".repeat(40));
  assert.equal((await (await premium.GET(req)).json()).isPremium, false);
  assert.equal(
    (await sponsored.POST(new NextRequest("https://example.org", { method: "POST" }))).status,
    503,
  );
  assert.equal(requests.length, 4);
});
