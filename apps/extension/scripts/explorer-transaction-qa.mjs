// Run after pnpm build:extension. All pages and RPC responses are synthetic.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";

const build = fileURLToPath(new URL("../build", import.meta.url));
const hash = "0x" + "ab".repeat(32);
const nextHash = "0x" + "cd".repeat(32);
// Blockscout TxDetails renders adjacent DetailedInfo cells. RawDataSnippet
// is a section inside the flex value cell and is absent until expansion.
const blockscout = `
  <div><div><i>?</i><div>Raw input</div></div></div>
  <div style="display:flex"><section style="width:100%">
    <div><button>Hex</button> Copy</div><div>0xa9059cbb</div>
  </section></div>
  <div>Decoded input data</div><div>transfer</div>`;
const etherscan = '<div class="row"><div>Input Data:</div><div class="col-md-9"><div id="rawtab">Native input</div></div></div>';
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  args: [
    "--host-resolver-rules=MAP * ~NOTFOUND",
    "--disable-extensions-except=" + build,
    "--load-extension=" + build,
  ],
});

try {
  const unexpected = [];
  const rpcs = new Map([
    ["ethereum-rpc.publicnode.com", "0x1"],
    ["rpc.mainnet.chain.robinhood.com", "0x1237"],
  ]);
  const requests = [];
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.protocol === "chrome-extension:") return route.continue();
    if (request.isNavigationRequest() && url.pathname.startsWith("/tx/")) {
      return route.fulfill({ contentType: "text/html", body: "<!doctype html><main></main>" });
    }
    if (request.method() === "POST" && rpcs.has(url.hostname)) {
      const { method, params, id } = request.postDataJSON();
      let result = "0x";
      if (method === "eth_chainId") result = rpcs.get(url.hostname);
      if (method === "eth_getTransactionByHash") {
        requests.push([url.hostname, params[0]]);
        result = {
          hash: params[0], from: "0x" + "11".repeat(20), to: "0x" + "22".repeat(20),
          input: "0xa9059cbb" + "0".repeat(24) + "33".repeat(20) + "0".repeat(63) + "1",
          value: "0x0",
        };
      }
      return route.fulfill({ json: { jsonrpc: "2.0", id, result } });
    }
    // Optional signature, label, token and reputation lookups stay offline.
    if (!/^\/(api\/(labels\/|bridge\/tokens|swap\/token-list|v1\/signatures\/)|v1\/snapshots\/|server\/v2\/contract\/|signature-database\/v1\/lookup|favicon\.ico)/.test(url.pathname)) {
      unexpected.push(url.origin + url.pathname);
    }
    return route.abort();
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const page = await context.newPage();
  const host = page.locator("#walletchan-explorer-transaction");
  const main = page.locator("main");
  for (const [site, rpc, markup] of [
    ["eth.blockscout.com", "ethereum-rpc.publicnode.com", blockscout],
    ["robinhoodchain.blockscout.com", "rpc.mainnet.chain.robinhood.com", blockscout],
    ["etherscan.io", "ethereum-rpc.publicnode.com", etherscan],
  ]) {
    await page.goto(`https://${site}/tx/${hash}`);
    await expect(host).toHaveCount(0);
    const expand = () => main.evaluate((el, html) => { el.innerHTML = html; }, markup);
    await expand();
    await expect(host).toBeVisible();
    const native = page.locator(markup === blockscout ? "section button" : "#rawtab");
    await expect(native).toBeHidden();
    await expect.poll(() => requests.at(-1)).toEqual([rpc, hash]);
    const frame = page.frames().find((item) => item.url().includes("/explorer.html?"));
    await expect(frame.getByText("Send tokens", { exact: true })).toBeVisible();
    // The tablist is intentionally in a closed shadow root.
    await host.click({ position: { x: 34, y: 20 } });
    await expect(native).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(native).toBeHidden();
    await main.evaluate((el) => el.replaceChildren());
    await expect(host).toHaveCount(0);
    await expand();
    await expect(host).toBeVisible();
    await page.evaluate((hash) => history.pushState({}, "", "/tx/" + hash), nextHash);
    await expect.poll(() => requests.at(-1)).toEqual([rpc, nextHash]);
    await worker.evaluate(() => chrome.storage.sync.set({ explorerEnhancementsEnabled: false }));
    await expect(host).toHaveCount(0);
    await expect(native).toBeVisible();
    await worker.evaluate(() => chrome.storage.sync.set({ explorerEnhancementsEnabled: true }));
    await expect(host).toBeVisible();
    console.log(site, "passed");
  }
  assert.deepEqual(unexpected, []);
} finally {
  await context.close();
}
