import { expect, type Page, type Worker } from "@playwright/test";

// Keep the real worker quote and the real account selector. Only the offline
// RPC balances, response timing and display expiry are synthetic.
export async function checkFees(page: Page, worker: Worker, payer: string) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const gas = button("Choose gas payer");
  const sign = button("Sign and rescue");
  const remember = page.getByRole("checkbox", { name: "Use as default" });
  const refresh = button("Refresh");
  const fees = page.getByRole("group", { name: "Rescue fees" });
  const result = await page.evaluate(() => chrome.runtime.sendMessage({
    type: "addPrivateKeyAccount", privateKey: "0x" + "33".repeat(32), displayName: "Alternate payer",
  }));
  expect(result.success, result.error).toBe(true);
  await worker.evaluate((empty) => {
    const rpc = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const { id, method, params } = JSON.parse(String(init?.body));
      if (method === "eth_getBalance" && params[0].toLowerCase() === empty)
        return Response.json({ id, jsonrpc: "2.0", result: "0x0" });
      return rpc(url, init);
    };
  }, payer.toLowerCase());
  await page.getByPlaceholder("Address, name or contact").fill("0x" + "3".repeat(40));
  const openPayers = async () => {
    await gas.click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByLabel("Loading balance")).toHaveCount(0);
    await expect(menu).not.toContainText(/\bETH\b|—/);
  };
  await openPayers();
  await page.getByRole("menuitem").first().click();
  await button("Scan assets").click();
  await page.getByRole("checkbox", { name: "Select ETH", exact: true }).press("Space");
  await page.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    let count = 0;
    Object.assign(chrome.runtime, {
      sendMessage(message: { type: string }, ...args: unknown[]) {
        if (message.type !== "reviewRescue") return Reflect.apply(send, chrome.runtime, [message, ...args]);
        const n = ++count;
        document.body.dataset.quotes = String(n);
        const gate = n === 1 && new Promise<void>((resolve) => window.addEventListener("release", () => resolve(), { once: true }));
        return send(message).then(async (response) => {
          if (gate) {
            await gate;
            document.body.dataset.unfunded = response.result?.id;
          }
          if (n === 2 && response.result) response.result.expires = Date.now() / 1000 + 14;
          return response;
        });
      },
    });
  });
  await button("Review rescue").click();
  await expect(page.getByRole("heading", { name: "Review rescue" })).toBeVisible();
  await expect(fees.getByLabel("Estimating gas")).toBeVisible();
  await expect(sign).toBeDisabled();
  await expect(gas).toBeEnabled();
  await expect(remember).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("release")));
  await expect(page.getByText(/The gas payer doesn’t have enough ETH/)).toBeVisible();
  await expect(fees.getByText(/^~\$/)).toBeVisible();
  await expect(refresh).toBeEnabled();
  const attempt = await page.evaluate(() => chrome.runtime.sendMessage({
    type: "confirmRescue", id: document.body.dataset.unfunded,
  }));
  expect(attempt.success).toBe(false);
  expect(attempt.error).toContain("The gas payer doesn’t have enough ETH");
  await openPayers();
  await page.getByRole("menuitem").filter({ hasText: "Alternate payer" }).click();
  await expect(gas).toContainText("Alternate payer");
  await expect(remember).toBeChecked();
  await expect(sign).toBeEnabled();
  await expect(page.getByText(/Review expired/)).toBeVisible();
  await refresh.click();
  await expect(sign).toBeEnabled();
  await expect(remember).toBeChecked();
  await remember.press("Space");
  await expect(remember).not.toBeChecked();
  await expect(sign).toBeEnabled();
  await expect(page.locator("body")).toHaveAttribute("data-quotes", "3");
  await openPayers();
  await page.getByRole("menuitem").first().click();
  await expect(page.getByText(/The gas payer doesn’t have enough ETH/)).toBeVisible();
  await expect(remember).toHaveCount(0);
  await button("Go back").click();
  await expect(page.getByRole("checkbox", { name: "Select ETH", exact: true })).toBeChecked();
  console.log("Verified delayed quote, insufficient funds, USD fee, payer changes, expiry and refresh");
}
