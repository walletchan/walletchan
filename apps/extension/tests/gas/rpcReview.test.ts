import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

test("single and batch gas errors block local signing until Retry succeeds", { timeout: 90_000 }, async t => {
  const server = await createServer({
    cacheDir: "node_modules/.vite-rpc-review",
    configFile: fileURLToPath(new URL("../../vite.config.preview.ts", import.meta.url)),
    server: { host: "127.0.0.1", port: 0, hmr: false },
    plugins: [{
      name: "fixture-gas-unavailable-until-retry",
      enforce: "pre",
      transform(source, id) {
        if (!id.endsWith("/preview/previewChrome.ts")) return;
        return source.replace(
          "const { route, scenario } = environment.parsed.state;\n  switch (message?.type)",
          `const { route, scenario } = environment.parsed.state;
          if (!window.sessionStorage.getItem("rpcRecovered") && ["estimateGas", "estimateBatchGasSequential"].includes(message?.type)) {
            return { error: "The selected RPC is rate limiting requests. Wait and retry, or change the RPC in Network settings." };
          }
          switch (message?.type)`,
        );
      },
    }],
  });
  t.after(() => server.close());
  await server.listen();
  const address = server.httpServer?.address();
  assert.ok(address && typeof address !== "string");
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  for (const route of ["tx", "batch"]) {
    const page = await browser.newPage({ viewport: { width: 360, height: 600 } });
    const origin = "http://127.0.0.1:" + address.port;
    await page.route("**/*", request => request.request().url().startsWith(origin + "/") ? request.continue() : request.abort());
    await page.goto(origin + "/preview/" + route + "?theme=midnight&frame=popup&scenario=default&wallet=privateKey&canvas=1");
    const confirm = page.getByRole("button", { name: "Confirm", exact: true });
    const retry = page.getByRole("button", { name: "Retry", exact: true }).first();
    await retry.waitFor({ timeout: 10_000 });
    await page.getByText(/selected RPC is rate limiting/).first().waitFor();
    assert.equal(await confirm.isDisabled(), true, route);
    assert.doesNotMatch(await page.locator("body").innerText(), /insufficient balance/i);
    await page.evaluate(() => sessionStorage.setItem("rpcRecovered", "1"));
    await retry.click();
    await page.getByText("Normal", { exact: true }).first().waitFor({ timeout: 6000 });
    await page.locator("button:enabled").filter({ hasText: /^Confirm$/ }).waitFor({ timeout: 6000 });
    assert.equal(await confirm.isEnabled(), true, route);
    assert.equal(await retry.count(), 0);
    await page.close();
  }
});
