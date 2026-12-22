import { expect, type Page, type Worker } from "@playwright/test";
import { checkPositions, installPositions } from "./rescue-positions-qa";
import { getAddress } from "viem";
import { BUILT_IN_CHAIN_URLS } from "../src/constants/externalUrls";

/** Disposable profile only. Use real storage and Add token, with offline metadata and balances. */
export async function checkInventory(page: Page, home: Page, payer: string, worker: Worker) {
  async function addFromHome(chainId: number, symbol: string, byte: string) {
    const result = await home.evaluate(
      (token) => chrome.runtime.sendMessage({ type: "addCustomToken", ...token }),
      { chainId, contractAddress: "0x" + byte.repeat(20), symbol, name: symbol, decimals: 18 },
    );
    expect(result.success).toBe(true);
  }
  await addFromHome(8453, "FROMHOME", "ab");
  await page.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    Object.assign(chrome.runtime, {
      sendMessage(message: { type: string }, ...args: unknown[]) {
        if (message.type === "fetchTokenInfo" && typeof args[0] === "function")
          return args[0]({ success: true, data: { symbol: "FROMRESCUE", name: "From rescue", decimals: 18 } });
        return Reflect.apply(send, chrome.runtime, [message, ...args]);
      },
    });
    const original = window.fetch;
    window.fetch = async (url, init) => {
      if (typeof init?.body === "string") {
        const { id, method, params } = JSON.parse(init.body);
        if (method === "eth_call" && params[0]?.data?.startsWith("0x70a08231")) {
          const result = "0x" + (42n * 10n ** 18n).toString(16).padStart(64, "0");
          return Response.json({ jsonrpc: "2.0", id, result });
        }
        if (method === "eth_getBalance") return Response.json({ jsonrpc: "2.0", id, result: "0x0" });
        if (method === "eth_call")
          return Response.json({ jsonrpc: "2.0", id, error: { code: -32000, message: "No Multicall" } });
      }
      return original(url, init);
    };
  });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const eth = page.getByRole("checkbox", { name: "Select ETH", exact: true });
  const base = page.getByRole("checkbox", { name: "Select ETH on Base", exact: true });
  await page.getByPlaceholder("Address, name or contact").fill(payer);
  await installPositions(page);
  await button("Scan assets").click();
  await expect(page.getByText("FROMHOME", { exact: true })).toBeVisible();
  const address = getAddress("0x" + "ab".repeat(20));
  const trigger = button("Show FROMHOME token contract");
  const copy = button("Copy FROMHOME token address");
  const explorer = page.getByRole("link", { name: "View FROMHOME token on explorer" });
  const selected = page.getByRole("checkbox", { name: "Select FROMHOME on Base" });
  await expect(button("Show ETH token contract")).toHaveCount(0);
  await expect(page.getByText(address.slice(0, 6) + "…" + address.slice(-4))).toHaveCount(0);
  await expect(copy).toBeHidden();
  await trigger.hover({ position: { x: 12, y: 15 } });
  await expect(copy).toBeVisible();
  await expect(page.getByText(address.slice(0, 8) + "..." + address.slice(-6))).toBeVisible();
  await expect(explorer).toHaveAttribute("href", BUILT_IN_CHAIN_URLS[8453].explorer + "/address/" + address);
  await expect(explorer).toHaveAttribute("target", "_blank");
  // Capture the copied value without touching the system clipboard.
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (value) => { document.body.dataset.qaCopied = value; };
  });
  await copy.click();
  await expect(page.locator("body")).toHaveAttribute("data-qa-copied", address);
  await expect(selected).not.toBeChecked();
  await button("Add token").hover();
  await expect(copy).toBeHidden();
  const symbol = page.getByText("FROMHOME", { exact: true });
  await symbol.hover();
  await expect(explorer).toBeVisible();
  await explorer.evaluate((link) => link.addEventListener("click", (event) => event.preventDefault(), { once: true }));
  await explorer.click();
  await expect(selected).not.toBeChecked();
  await symbol.click();
  await expect(selected).toBeChecked();
  await selected.press("Space");
  await expect(selected).not.toBeChecked();
  await eth.press("Space");
  await base.press("Space");
  const token = "0x" + "cd".repeat(20);
  await button("Add token").click();
  await expect(page.getByPlaceholder("0x...")).toBeVisible();
  await expect(page.getByText(/WalletChan reads the token name|Choose the network, then paste/)).toHaveCount(0);
  await page.getByPlaceholder("0x...").fill(token);
  await button("Add token").last().click();
  await expect(page.getByText("FROMRESCUE", { exact: true })).toBeVisible();
  const saved = await home.evaluate(async () => (await chrome.storage.local.get("customTokens")).customTokens);
  expect(saved).toContainEqual(expect.objectContaining({ contractAddress: token, symbol: "FROMRESCUE" }));
  await button("Change network, currently All networks").click();
  await page.getByRole("button", { name: /^Base Base( |$)/ }).click();
  await expect(eth).toHaveCount(0);
  await expect(base).toBeChecked();
  await button("Change network, currently Base").click();
  await page.getByText("All networks", { exact: true }).click();
  await button("DeFi").click();
  await checkPositions(page);
  await button("NFTs").click();
  await button("Tokens").click();
  await expect(eth).toBeChecked();
  await expect(base).toBeChecked();
  await addFromHome(1, "NEWETH", "ef");
  await expect(page.getByText("NEWETH", { exact: true })).toBeVisible();
  await expect(page.getByText("42", { exact: true })).toHaveCount(3, { timeout: 10000 });
  await worker.evaluate(() => {
    const rpc = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const { id, method, params } = JSON.parse(String(init?.body || "{}"));
      if (method === "eth_call" && params[0]?.data?.startsWith("0x70a08231")) {
        const result = "0x" + (42n * 10n ** 18n).toString(16).padStart(64, "0");
        return Response.json({ jsonrpc: "2.0", id, result });
      }
      return rpc(url, init);
    };
  });
  await base.press("Space");
  const newToken = page.getByRole("checkbox", { name: "Select NEWETH", exact: true });
  await newToken.press("Space");
  await button("Review rescue").click();
  await expect(page.getByRole("heading", { name: "Review rescue", exact: true })).toBeVisible();
  const reviewed = getAddress("0x" + "ef".repeat(20));
  const reviewTrigger = button("Show NEWETH token contract");
  const reviewCopy = button("Copy NEWETH token address");
  await expect(page.getByText(reviewed.slice(0, 6) + "..." + reviewed.slice(-4))).toHaveCount(0);
  await expect(reviewCopy).toBeHidden();
  await reviewTrigger.hover({ position: { x: 12, y: 15 } });
  await expect(reviewCopy).toBeVisible();
  await reviewCopy.click();
  await expect(page.locator("body")).toHaveAttribute("data-qa-copied", reviewed);
  await button("Go back").hover();
  await expect(reviewCopy).toBeHidden();
  await reviewTrigger.getByText("NEWETH", { exact: true }).hover();
  await expect(page.getByRole("link", { name: "View NEWETH token on explorer" }))
    .toHaveAttribute("href", BUILT_IN_CHAIN_URLS[1].explorer + "/address/" + reviewed);
  await expect(page.getByText("Contracts and exact amounts")).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(button("Sign and rescue")).toBeEnabled();
  const accounts = page.getByRole("group", { name: "Rescue accounts" });
  const from = accounts.getByText("From", { exact: true });
  const recipient = accounts.getByText("Recipient", { exact: true });
  await expect(accounts.getByText("Compromised", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Assets", exact: true })).toBeVisible();
  await expect(from).toBeVisible();
  await expect(recipient).toBeVisible();
  expect((await from.boundingBox())!.y).toBeLessThan((await recipient.boundingBox())!.y);
  const fees = page.getByRole("group", { name: "Rescue fees" });
  await expect(fees.getByText("Gas payer", { exact: true })).toBeVisible();
  await fees.getByRole("button", { name: "Gas fee on Ethereum" }).click();
  await expect(fees.getByText("New delegate")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Normal/, pressed: true })).toBeVisible();
  await page.keyboard.press("Escape");
  const fee = fees.getByRole("button", { name: "Gas fee on Ethereum" });
  await expect(fee).toHaveAttribute("aria-expanded", "false");
  await expect(fee).toBeFocused();
  await expect(page.getByRole("button", { name: /^Normal/, pressed: true })).toBeHidden();
  await expect(button("Sign and rescue")).toBeInViewport();
  await button("Go back").click();
  await expect(newToken).toBeChecked();
  await expect(eth).toBeChecked();
  console.log("Verified shared tokens, selection and contract tools in the picker and review");
}
