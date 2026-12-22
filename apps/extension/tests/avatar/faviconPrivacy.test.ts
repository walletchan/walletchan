import assert from "node:assert/strict";
import test from "node:test";
import { isAllowedRemoteImageUrl } from "../../src/lib/remoteImagePolicy";
import { fetchAndCacheAvatarImage } from "../../src/chrome/avatar/coordinator";
import { buildBrowserFaviconUrl, browserFaviconForHostname, cachedSiteFavicon } from "../../src/lib/browserFavicon";

test("legacy favicon-service URLs are rejected before cache lookup, fetch or redirect", async () => {
  for (const url of [
    "https://t1.gstatic.com/faviconV2?url=https%3A%2F%2Fapp.aave.com",
    "https://t2.gstatic.com/faviconV2/?url=https%3A%2F%2Fapp.uniswap.org",
    "https://www.google.com/s2/favicons?domain=wallet.example",
    "https://google.com/s2/favicons/?domain_url=https://wallet.example",
  ]) {
    assert.equal(isAllowedRemoteImageUrl(url), false, url);
    // No Chrome globals are installed: any cache/network access would throw.
    assert.equal(await fetchAndCacheAvatarImage(url), null);
  }
  assert.equal(isAllowedRemoteImageUrl("https://images.example/token.png"), true);
});

test("browser favicon lookup stays inside this extension and fails closed on Firefox", () => {
  const page = "https://app.aave.com/swap?secret=value#state";
  const cache = new URL(buildBrowserFaviconUrl(page, "chrome-extension://walletchan/")!);
  assert.equal(cache.origin, "null"); // URL's opaque extension origin; compare host/protocol explicitly.
  assert.equal(cache.protocol, "chrome-extension:");
  assert.equal(cache.host, "walletchan");
  assert.equal(cache.pathname, "/_favicon/");
  assert.equal(cache.searchParams.get("pageUrl"), page);
  assert.equal(buildBrowserFaviconUrl(page, "moz-extension://walletchan/"), undefined);
  for (const value of ["javascript:alert(1)", "file:///etc/passwd", "https://user:password@app.aave.com", "data:image/png;base64,AQ=="]) {
    assert.equal(buildBrowserFaviconUrl(value, "chrome-extension://walletchan/"), undefined);
  }
  assert.equal(browserFaviconForHostname("rpc.example/api-key?secret"), undefined);
});

test("RPC logos omit the browser globe and keep distinct cached icons without contacting the provider", async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: { runtime: { getURL: (path: string) => "chrome-extension://walletchan" + path } },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "chrome", original);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  const requests: URL[] = [];
  const png = (id: number) => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, id]);
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const request = new URL(url);
    requests.push(request);
    const page = request.searchParams.get("pageUrl");
    if (page === "https://failed.example/") throw Error("Unavailable");
    return new Response(png(page === "https://cached.example/" ? 2 : 1));
  });
  const [missing, cached, failed] = await Promise.all([
    cachedSiteFavicon("uncached.example"),
    cachedSiteFavicon("cached.example"),
    cachedSiteFavicon("failed.example"),
  ]);
  assert.equal(missing, undefined);
  assert.equal(cached, "data:image/png;base64," + Buffer.from(png(2)).toString("base64"));
  assert.equal(failed, undefined);
  assert.equal(requests.length, 4); // One shared comparison for the three lookups.
  for (const request of requests) {
    assert.equal(request.protocol, "chrome-extension:");
    assert.equal(request.host, "walletchan");
    assert.equal(request.pathname, "/_favicon/");
  }
});
