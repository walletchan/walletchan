import { expect, type Page, type Worker } from "@playwright/test";
import { getAddress, maxUint256 } from "viem";
import { BUILT_IN_CHAIN_URLS, WALLETCHAN_NFT_API } from "../src/constants/externalUrls";

export async function checkNfts(page: Page, payer: string, owner: string, worker: Worker) {
  const contract = getAddress("0x" + "fa".repeat(20));
  const tokenId = maxUint256.toString();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const calls = () => page.evaluate(() => Number(document.body.dataset.nftCalls ?? "0"));
  const mode = process.argv.includes("--empty") ? "empty" : process.argv.includes("--retry") ? "retry" : "pages";
  await page.evaluate(({ contract, tokenId, base, mode }) => {
    const original = window.fetch;
    let count = 0;
    navigator.clipboard.writeText = async (value) => { document.body.dataset.copied = value; };
    const gate = new Promise<void>((resolve) => {
      document.addEventListener("showNfts", () => resolve(), { once: true });
    });
    window.fetch = async (url, init) => {
      const target = String(url);
      if (!target.startsWith(base)) return original(url, init);
      const current = ++count;
      document.body.dataset.nftCalls = String(count);
      await gate;
      const payload = { address: new URL(target).searchParams.get("address"), source: "zerion" };
      const item = { chainId: 1, tokenAddress: contract.toLowerCase(), tokenId, standard: "erc1155", balance: "1" };
      if (mode === "empty") return Response.json({ ...payload, items: [] });
      if (current === 1 && mode === "retry") return new Response("", { status: 503 });
      if (new URL(target).searchParams.has("cursor")) return Response.json({ ...payload, items: [{
        ...item, tokenId: "5", collectionName: "Second page",
      }] });
      return Response.json({ ...payload, items: [
        { ...item, standard: "erc721", tokenAddress: "0x" + "24".repeat(20), name: "Nightfall #837",
          collectionName: "Skylines", tokenId: "837", imageUrl: "https://nft2-cdn.alchemy.com/eth-mainnet/fixture" },
        item,
        { ...item, tokenId: "16", spam: true, collectionName: "Flagged" },
        { ...item, chainId: 8453, tokenAddress: "0x" + "dc".repeat(20), collectionName: "Gallery Editions",
          tokenId: "14", balance: "7" },
      ], nextCursor: mode === "pages" ? "zerion:page2" : undefined });
    };
  }, { contract, tokenId, base: WALLETCHAN_NFT_API + "?address=" + owner.toLowerCase(), mode });
  await worker.evaluate(() => {
    const original = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (String(url) !== "https://nft2-cdn.alchemy.com/eth-mainnet/fixture") return original(url, init);
      const canvas = new OffscreenCanvas(36, 36);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#35306c";
      ctx.fillRect(0, 0, 36, 36);
      ctx.fillStyle = "#ffad43";
      ctx.beginPath();
      ctx.arc(22, 13, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#15182e";
      for (let x = 0; x < 36; x += 6) ctx.fillRect(x, 16 + x % 10, 6, 20);
      return new Response(await canvas.convertToBlob());
    };
  });
  await page.getByPlaceholder("Address, name or contact").fill(payer);
  await button("Scan assets").click();
  await expect(button("NFTs")).toBeVisible();
  await expect(button("Add token").locator("svg")).toHaveCount(1);
  if (process.env.WALLETCHAN_TOKEN_CAPTURE) await page.screenshot({ path: process.env.WALLETCHAN_TOKEN_CAPTURE });
  expect(await calls()).toBe(0);
  await button("NFTs").click();
  const hideSpam = page.getByRole("checkbox", { name: "Hide spam" });
  await expect(hideSpam).toBeChecked();
  const skeleton = page.getByRole("status", { name: "Loading NFTs" });
  await expect(skeleton).toBeVisible();
  await expect(skeleton.locator("[data-skeleton-row]")).toHaveCount(3);
  await expect(page.getByText("No NFTs found.")).toHaveCount(0);
  await button("Tokens").click();
  await button("NFTs").click();
  expect(await calls()).toBe(1);
  await page.evaluate(() => { document.dispatchEvent(new Event("showNfts")); });
  await expect(skeleton).toHaveCount(0);
  if (mode === "empty") {
    await expect(page.getByText("No NFTs found.")).toBeVisible();
    await button("Tokens").click();
    await button("NFTs").click();
    expect(await calls()).toBe(1);
    await button("Refresh assets").click();
    await expect.poll(calls).toBe(2);
    await expect(page.getByText("No NFTs found.")).toBeVisible();
    await button("Tokens").click();
    await button("Refresh assets").click();
    await expect(button("Refresh assets")).toBeEnabled();
    expect(await calls()).toBe(2);
    await button("NFTs").click();
    await expect.poll(calls).toBe(3);
    await expect(page.getByText("No NFTs found.")).toBeVisible();
    console.log("Verified empty NFT lookup, tab reuse and refresh from either tab");
    return;
  }
  if (mode === "retry") {
    await expect(page.getByText("Couldn’t load NFTs.")).toBeVisible();
    await button("Retry").click();
    await expect(button("Retry")).toHaveCount(0);
  }
  const art = button("Show Nightfall token contract").locator("img").first();
  await expect(art).toHaveAttribute("src", /^data:image\/(png|webp)/);
  await expect(page.getByText("Nightfall", { exact: true })).toBeVisible();
  await expect(page.getByText("Base · ERC-1155", { exact: true })).toBeVisible();
  if (process.env.WALLETCHAN_NFT_CAPTURE) await page.screenshot({ path: process.env.WALLETCHAN_NFT_CAPTURE });
  const flagged = page.getByRole("checkbox", { name: "Select Flagged #16" });
  await expect(flagged).toHaveCount(0);
  await hideSpam.press("Space");
  await expect(flagged).toBeVisible();
  await flagged.press("Space");
  await hideSpam.press("Space");
  await expect(flagged).toBeChecked();
  await flagged.press("Space");
  await expect(flagged).toHaveCount(0);
  await button("Change network, currently All networks").click();
  await page.getByRole("button", { name: /^Base Base( |$)/ }).click();
  await expect(art).toHaveCount(0);
  await expect(page.getByText("Gallery Editions", { exact: true })).toBeVisible();
  await button("Change network, currently Base").click();
  await page.getByText("All networks", { exact: true }).click();
  await expect(hideSpam).toBeChecked();
  await expect(page.getByText("×7", { exact: true })).toBeVisible();
  const idLabel = "#" + tokenId.slice(0, 5) + "…" + tokenId.slice(-5);
  const short = page.getByText(idLabel, { exact: true });
  const check = page.getByRole("checkbox", { name: "Select ERC-1155 #" + tokenId, exact: true });
  const trigger = button("Show ERC-1155 token contract");
  await expect(short).toBeVisible();
  await expect(page.locator("li").filter({ has: check }).locator(".chakra-checkbox__control")).toBeInViewport();
  await expect(page.getByText(tokenId, { exact: true })).toHaveCount(0);
  await trigger.hover();
  const copy = button("Copy ERC-1155 token address");
  await expect(copy).toBeVisible();
  await expect(page.getByText(tokenId, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "View ERC-1155 token on explorer" }))
    .toHaveAttribute("href", BUILT_IN_CHAIN_URLS[1].explorer + "/address/" + contract);
  await copy.click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", contract);
  await button("Copy token ID").click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", tokenId);
  await expect(check).not.toBeChecked();
  await trigger.click();
  await expect(check).toBeChecked();
  await button("Add NFT").hover();
  await expect(copy).toBeHidden();
  const search = page.getByPlaceholder("Name, collection, contract or ID");
  await search.fill("Skylines");
  await expect(page.getByRole("checkbox", { name: /^Select / })).toHaveCount(1);
  await expect(art).toBeVisible();
  await search.fill(tokenId);
  await expect(page.getByRole("checkbox", { name: /^Select / })).toHaveCount(1);
  await search.clear();
  if (mode === "pages") {
    await button("Load more NFTs").click();
    await expect(page.getByText("Second page", { exact: true })).toBeVisible();
    await expect(button("Load more NFTs")).toHaveCount(0);
  }
  await button("Tokens").click();
  await button("NFTs").click();
  expect(await calls()).toBe(2);
  await expect(check).toBeChecked();
  await expect(page.getByText("Some NFTs may be missing.")).toHaveCount(0);
  await button("Add NFT").click();
  const form = page.locator("#rescue-add-nft");
  await expect(form).toBeVisible();
  await form.getByRole("button", { name: "ERC-1155" }).click();
  await form.getByLabel("Contract address").fill(contract);
  await form.getByLabel("Token ID").fill(String(maxUint256 + 1n));
  await expect(button("Add to selection")).toBeDisabled();
  await form.getByLabel("Token ID").fill("41");
  await button("Add to selection").click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /^Select ERC-1155 #41/ })).toBeChecked();
  await expect(page.getByText(/^2 selected/)).toBeVisible();
  await worker.evaluate(() => {
    const rpc = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const { id, method, params } = JSON.parse(String(init?.body || "{}"));
      if (method === "eth_call" && params[0]?.data?.startsWith("0x00fdd58e"))
        return Response.json({ id, jsonrpc: "2.0", result: "0x" + "1".padStart(64, "0") });
      return rpc(url, init);
    };
  });
  await button("Review rescue").click();
  await expect(page.getByRole("heading", { name: "Review rescue" })).toBeVisible();
  await expect(button("Sign and rescue")).toBeEnabled();
  const reviewed = page.getByRole("button", { name: "Show ERC-1155 token contract" }).filter({ hasText: idLabel });
  await expect(reviewed).toBeVisible();
  await reviewed.focus();
  await expect(copy).toBeVisible();
  console.log("Verified NFT skeleton, tab reuse, " + mode + ", precise IDs, contract tools, manual entry and review");
}
