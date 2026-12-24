import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET } from "../app/api/portfolio/route";
import { zerionProvider } from "../app/api/portfolio/providers/zerion";
import { alchemyProvider } from "../app/api/portfolio/providers/alchemy";

test("forced balance reads bypass provider caches, including paginated positions", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; init: RequestInit & { next?: { revalidate?: number | false } } }> = [];
  let positionPage = 0;
  globalThis.fetch = (async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes("/positions/")) {
      positionPage += 1;
      return Response.json({ data: [], links: { next: positionPage % 2 === 1 ? "https://api.zerion.io/v1/wallets/test/positions/?page=2" : null } });
    }
    if (url.includes("/chains/")) return Response.json({ data: [] });
    return Response.json({ data: { tokens: [] } });
  }) as typeof fetch;
  try {
    for (const provider of [zerionProvider, alchemyProvider]) {
      for (const forceRefresh of [false, true]) {
        calls.length = 0;
        await provider.fetch("0x0000000000000000000000000000000000000001", [8453], { forceRefresh });
        const balanceCalls = calls.filter(({ url }) => !url.includes("/chains/"));
        assert.ok(balanceCalls.length > 0, provider.name);
        if (provider === zerionProvider) assert.equal(balanceCalls.length, 2);
        const bypassCache = forceRefresh || provider === alchemyProvider;
        for (const { init } of balanceCalls) {
          assert.equal(init.cache, bypassCache ? "no-store" : undefined, provider.name);
          assert.equal(init.next?.revalidate, bypassCache ? undefined : 60, provider.name);
        }
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("portfolio stops at Zerion on success and falls back directly to Alchemy on a rate limit", async t => {
  const calls: string[] = [];
  let rateLimited = false;
  t.mock.method(globalThis, "fetch", async () => Response.json({ result: "0x0" }));
  t.mock.method(console, "warn", () => {});
  for (const provider of [zerionProvider, alchemyProvider]) {
    t.mock.method(provider, "isConfigured", () => true);
    t.mock.method(provider, "fetch", async () => {
      calls.push(provider.name);
      if (provider === zerionProvider && rateLimited) throw new Error("Zerion 429");
      return { tokens: [], defiPositions: [] };
    });
  }
  const request = new NextRequest("https://localhost/api/portfolio?address=0x1111111111111111111111111111111111111111");
  assert.equal((await (await GET(request)).json()).source, "zerion");
  assert.deepEqual(calls, ["zerion"]);
  calls.length = 0;
  rateLimited = true;
  const response = await GET(request);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).source, "alchemy");
  assert.deepEqual(calls, ["zerion", "alchemy"]);
});
