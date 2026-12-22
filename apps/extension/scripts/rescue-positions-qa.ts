import { expect, type Page } from "@playwright/test";

// A simulated withdrawal changes both the DeFi position and the token balance.
// Use the same sanitized logo cache path as Home, without external requests.
export async function installPositions(page: Page) {
  await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 20;
    const ctx = canvas.getContext("2d")!;
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    Object.assign(chrome.runtime, {
      sendMessage(message: { type: string; url?: string }, ...args: unknown[]) {
        if (message.type === "cacheAvatarImage" && message.url?.startsWith("https://logos.example/") &&
            typeof args[0] === "function") {
          ctx.fillStyle = message.url.endsWith("coin") ? "#2463c2" : "#8677ed";
          ctx.fillRect(0, 0, 20, 20);
          ctx.fillStyle = "white";
          ctx.fillText(message.url.endsWith("coin") ? "$" : "A", 6, 14);
          return args[0]({ dataUrl: canvas.toDataURL() });
        }
        return Reflect.apply(send, chrome.runtime, [message, ...args]);
      },
    });
    const original = window.fetch;
    let scans = 0;
    window.fetch = async (url, init) => {
      if (!String(url).includes("/portfolio?")) return original(url, init);
      document.body.dataset.scans = String(++scans);
      if (!String(url).includes("refresh=1") || init?.cache !== "no-store") throw Error("Expected forced scan");
      if (scans === 2) return new Response("", { status: 503 });
      const payload = await (await original(url, init)).json();
      const coin = {
        chainId: 8453, symbol: "USDC", name: "USD Coin", decimals: 6, contractAddress: "0x" + "45".repeat(20),
        balance: "3.6697", balanceFormatted: "3.6697", priceUsd: 1, valueUsd: 3.6697, logoUrl: "https://logos.example/coin",
      };
      const points = {
        ...coin, chainId: 1, symbol: "Avon Points", balance: "370.8557", balanceFormatted: "370.8557",
        valueUsd: 0, logoUrl: undefined,
      };
      payload.defiPositions = [{
        chainId: 1, protocol: "Merkl", type: "rewards", name: "Merkl Rewards", valueUsd: 0,
        siteUrl: "http://localhost/", assets: [], rewardAssets: [points],
      }];
      if (scans === 1) payload.defiPositions.unshift({
        chainId: 8453, protocol: "AAVE V3", protocolLogo: "https://logos.example/app", type: "lending",
        name: "Aave V3 Lending", valueUsd: coin.valueUsd, siteUrl: "https://aave.example/app", assets: [coin],
      });
      else payload.tokens.push(coin);
      return Response.json(payload);
    };
  });
}

export async function checkPositions(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const refresh = button("Refresh assets");
  const link = page.getByRole("link", { name: "Open AAVE V3 website" });
  const rewards = page.getByText("Avon Points", { exact: true });
  await expect(link).toHaveAttribute("href", "https://aave.example/app");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("link", { name: "Open Merkl website" })).toHaveCount(0);
  await expect(page.getByText("$0.00", { exact: true })).toHaveCount(2);
  await expect(page.getByText("$3.67", { exact: true })).toHaveCount(2);
  await expect(page.locator('li').filter({ has: link }).locator('img[src^="data:image/png"]')).toHaveCount(2);
  expect((await link.boundingBox())!.y).toBeLessThan((await rewards.boundingBox())!.y);
  await expect(page.locator("body")).toHaveAttribute("data-scans", "1");
  await button("Change network, currently All networks").click();
  await page.getByRole("button", { name: /^Base Base( |$)/ }).click();
  await expect(rewards).toHaveCount(0);
  await refresh.click();
  await expect(page.getByRole("alert")).toContainText("Couldn’t refresh assets");
  await expect(link).toBeVisible();
  await refresh.press("Enter");
  await expect(page.getByRole("heading", { name: "Choose assets" })).toBeVisible();
  await expect(page.getByText("No DeFi positions", { exact: true })).toBeVisible();
  await expect(link).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(button("Change network, currently Base")).toBeVisible();
  await button("View all networks").click();
  await expect(rewards).toBeVisible();
  await button("Tokens").click();
  await expect(page.getByRole("checkbox", { name: "Select USDC on Base" })).not.toBeChecked();
  await expect(page.getByText("3.6697", { exact: true })).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-scans", "3");
  console.log("Verified shared positions, logos, links, zero-value rewards, failure recovery and withdrawal refresh");
}
