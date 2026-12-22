// Test-only EIP-1193 site in an offline disposable browser context.
import { expect, type BrowserContext, type Page, type Worker } from "@playwright/test";
import { parseTransaction, keccak256, type Hex, recoverTransactionAddress } from "viem";
import { checkRescueSignatures } from "./rescue-signature-qa";
import { checkForwardActivity } from "./rescue-forward-activity-qa";
import { checkIncomingPreview, mockIncomingPreview } from "./rescue-forward-qa";
import { connectQaDapp } from "./extension-dapp-qa-support";

export async function checkSponsoredProvider(
  context: BrowserContext,
  worker: Worker,
  wallet: Page,
  sourceId: string,
  source: string,
  payer: string,
  mode: string,
) {
  const id = new URL(wallet.url()).hostname;
  const recipient = "0x" + "3".repeat(40);
  const target = "0x" + "4".repeat(40);
  const site = "https://rescue-qa.example/";
  await wallet.evaluate((accountId) => chrome.runtime.sendMessage({ type: "setActiveAccount", accountId }), sourceId);
  await wallet.evaluate(() => chrome.runtime.sendMessage({ type: "ensureNetworksInfo" }));
  // Leave a real draft open while the dapp triggers approvals in other surfaces.
  if (process.argv.includes("--same-seed")) await wallet.getByRole("button", { name: "Go back", exact: true }).click();
  const draft = wallet.getByPlaceholder("Address, name or contact");
  await draft.fill(recipient);
  const checkDraft = async () => {
    await expect(wallet.getByRole("heading", { name: "Choose your accounts" })).toBeVisible();
    await expect(draft).toHaveValue(recipient);
  };
  for (const other of context.pages())
    if (other !== wallet && other.url().includes("/index.html")) await other.close();
  const dapp = await context.newPage();
  dapp.on("pageerror", (e) => console.log("Provider error", e.message));
  await dapp.route(site, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><title>Rescue QA</title>
 <script>
 window.__walletQa={};
 window.addEventListener("eip6963:announceProvider",e=>{
 if(e.detail.info.rdns==="com.walletchan")window.__walletQa.provider=e.detail.provider;
 });
 setInterval(()=>window.dispatchEvent(new Event("eip6963:requestProvider")),100);
 </script>`,
    }),
  );
  await dapp.goto(site);
  await connectQaDapp(dapp, id, "__walletQa");
  const from = await dapp.evaluate(() => (window as any).__walletQa.address);
  expect(from.toLowerCase()).toBe(source.toLowerCase());
  await checkDraft();
  const regular = await context.newPage();
  await regular.goto("chrome-extension://" + id + "/index.html");
  await expect(regular.getByRole("button", { name: "Send", exact: true })).toBeVisible();
  await checkRescueSignatures(dapp, source, regular, checkDraft);
  await checkDraft();
  expect(await worker.evaluate(() => (globalThis as any).sent)).toBe(0);
  const batch = mode === "batch";
  const incoming = process.argv.includes("--incoming");
  const saved = batch ? "0x" + "5".repeat(40) : undefined;
  if (saved) {
    const result = await wallet.evaluate(({ accountId, recipient }) =>
      chrome.runtime.sendMessage({ type: "setCompromised", accountId, enabled: true, recipient }),
      { accountId: sourceId, recipient: saved });
    expect(result.success).toBe(true);
  }
  if (incoming) await mockIncomingPreview(context, batch);
  const pending = context.waitForEvent("page", { timeout: 20000 });
  await dapp.evaluate(
    ({ from, batch, target }) => {
      const qa = (window as any).__walletQa;
      const call = { to: target, value: "0x0", data: "0x12345678" };
      const req = batch
        ? {
            method: "wallet_sendCalls",
            params: [
              {
                version: "2.0.0",
                chainId: "0x1",
                from,
                atomicRequired: true,
                calls: [call, { ...call, data: "0xabcdef01" }],
              },
            ],
          }
        : { method: "eth_sendTransaction", params: [{ from, ...call }] };
      qa.provider.request(req).then(
        (result: any) => {
          qa.result = result;
        },
        (e: any) => {
          qa.error = e.message;
        },
      );
    },
    { from, batch, target },
  );
  const popup = await pending;
  popup.setDefaultTimeout(12000);
  try {
    const button = (name: string) => popup.getByRole("button", { name, exact: true });
    await expect(regular.getByRole("button", { name: "Choose gas payer", exact: true })).toBeVisible();
    await checkDraft();
    await regular.close();
    // A newly opened Rescue tab also leaves the queued request for the popup.
    const cold = await context.newPage();
    await cold.goto(wallet.url());
    await expect(cold.getByRole("button", { name: "Get started", exact: true })).toBeVisible();
    await cold.close();
    await expect(button("Reject")).toBeInViewport();
    await expect(button("Choose gas payer")).toBeInViewport();
    const sign = button("Sign privately");
    const fee = button("Gas fee on Ethereum");
    const route = button("RPC settings for Ethereum");
    if (!incoming) await expect(sign).toBeDisabled();
    await expect(button("Review fees")).toHaveCount(0);
    await expect(popup.getByText("Submission", { exact: true })).toHaveCount(0);
    await expect(popup.getByRole("dialog")).toHaveCount(0);
    // Menu balances use the configured read RPC from the popup, outside the worker fixture.
    await popup.route("https://**/*", async (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.fallback();
      const { id, method, params } = request.postDataJSON();
      const result = method === "eth_chainId" ? "0x1"
        : method === "eth_getBalance" && params[0].toLowerCase() === payer.toLowerCase() ? "0xde0b6b3a7640000" : undefined;
      if (!result) return route.fallback();
      await route.fulfill({ json: { id, jsonrpc: "2.0", result } });
    });
    await button("Choose gas payer").click();
    await expect(popup.getByRole("menuitem").first()).toContainText("1 ETH");
    await popup.getByRole("menuitem").first().click();
    if (incoming) {
      await checkIncomingPreview(popup, recipient, batch, saved);
      const stored = await worker.evaluate(async () => (await chrome.storage.local.get("accounts")).accounts);
      expect(stored[1].rescueLastRecipient).toBe(saved);
      if (process.argv.includes("--forward-activity"))
        await checkForwardActivity(popup, worker, source, payer, recipient, batch);
      return;
    }
    const warning = popup.getByRole("status").filter({ hasText: /The gas payer shares/ });
    const expectedWarnings = process.argv.includes("--same-seed") ? 1 : 0;
    await expect(warning).toHaveCount(expectedWarnings);
    await button("Choose gas payer").click();
    await expect(popup.getByRole("menuitem")).toHaveCount(1);
    await popup.getByRole("menuitem").click();
    const remember = popup.getByRole("checkbox", { name: "Use as default", exact: true });
    await expect(remember).toBeChecked();
    await expect(sign).toBeEnabled();
    await expect(fee).toBeInViewport();
    await expect(route).toHaveText("Flashbots");
    await route.click();
    const drawer = popup.getByRole("dialog");
    await expect(drawer.getByRole("tab", { name: "Private Mempool", selected: true })).toBeVisible();
    // The drawer hides sibling portals. Focus must stay in the visible dialog.
    const endpoint = drawer.locator('button[aria-haspopup="menu"]');
    await endpoint.click();
    const menu = drawer.getByRole("menu");
    await expect(menu).toBeVisible();
    await popup.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await popup.keyboard.press("Escape");
    await expect(endpoint).toBeFocused();
    if (process.argv.includes("--review-rpc")) {
      await drawer.getByRole("tab", { name: "Custom RPC" }).click();
      await drawer.getByText("Choose RPC endpoint").click();
      await menu.getByRole("menuitem", { name: /Use .* RPC endpoint/ }).first().click();
      await button("Save").click();
      await expect(drawer).toHaveCount(0);
      await expect(button("Sign and send")).toBeEnabled();
      await expect(route).not.toHaveText("Flashbots");
      await route.click();
      await drawer.getByRole("tab", { name: "Private Mempool" }).click();
      await button("Save").click();
      await expect(route).toHaveText("Flashbots");
      await expect(sign).toBeEnabled();
    } else {
      await popup.keyboard.press("Escape");
      await expect(route).toBeFocused();
    }
    await expect(drawer).toHaveCount(0);
    await popup.getByText("Forward received tokens").click();
    if (saved) await expect(popup.getByPlaceholder("Address, name or contact")).toHaveValue(saved);
    const kind = popup.getByLabel("Asset type");
    await kind.selectOption("erc721");
    await popup.getByLabel("Token ID").fill("0");
    await expect(popup.getByLabel("Quantity")).toHaveCount(0);
    await kind.selectOption("erc1155");
    await expect(popup.getByLabel("Token ID")).toHaveValue("");
    await popup.getByLabel("Token ID").fill("7");
    await popup.getByLabel("Quantity").fill("4");
    await popup.getByPlaceholder("0x…", { exact: true }).fill("0x" + "c".repeat(40));
    await popup.getByPlaceholder("Address, name or contact").fill(recipient);
    if (!process.argv.includes("--contract-recipient")) await expect(sign).toBeEnabled();
    await kind.selectOption("native");
    await popup.getByLabel("Amount in ETH").fill("0.1");
    await popup.getByPlaceholder("Address, name or contact").fill(recipient);
    const contract = process.argv.includes("--contract-recipient");
    const consent = popup.getByRole("checkbox", { name: /verified the recipient contract/ });
    await expect(fee).toBeEnabled();
    if (contract) {
      await expect(sign).toBeDisabled();
      await popup.getByText("I verified the recipient contract accepts these assets.").click();
      await expect(consent).toBeChecked();
    }
    await expect(sign).toBeEnabled();
    await fee.click();
    await popup.getByRole("button", { name: /^Fast/ }).click();
    await expect(fee).toContainText("Fast");
    if (contract) {
      await expect(sign).toBeDisabled();
      await expect(consent).not.toBeChecked();
      await popup.getByText("I verified the recipient contract accepts these assets.").click();
      await expect(consent).toBeChecked();
    }
    await expect(warning).toHaveCount(expectedWarnings);
    await expect(popup.getByLabel("Amount in ETH")).toHaveValue("0.1");
    await expect(popup.getByPlaceholder("Address, name or contact")).toHaveValue(recipient);
    await expect(remember).toBeChecked();
    await expect(sign).toBeEnabled();
    await button("Sign privately").click();
    const raw = await Promise.race([
      worker.evaluate(() => (globalThis as any).simulated as Promise<`0x04${string}`>),
      new Promise<never>((_, reject) => setTimeout(() => reject(Error("Worker did not simulate")), 12000).unref()),
    ]);
    const tx = parseTransaction(raw);
    // Fast on the fixture’s 1 gwei block, including the appended claim.
    expect(tx.maxPriorityFeePerGas).toBe(2_250_000_000n);
    expect(tx.maxFeePerGas).toBe(4_250_000_000n);
    expect(tx.gas).toBe(batch ? 1_650_000n : 1_300_000n);
    expect((await recoverTransactionAddress({ serializedTransaction: raw })).toLowerCase()).toBe(payer.toLowerCase());
    expect(tx.data?.toLowerCase().includes(recipient.slice(2))).toBe(true);
    expect(tx.data?.toLowerCase().includes(target.slice(2))).toBe(true);
    const hash = keccak256(raw);
    await worker.evaluate((hash: Hex) => (globalThis as any).respond(hash), hash);
    await dapp.waitForFunction(
      () => {
        const qa = (window as any).__walletQa;
        return qa.result || qa.error;
      },
      undefined,
      { timeout: 12000 },
    );
    const answer = await dapp.evaluate(() => {
      const { result, error } = (window as any).__walletQa;
      return { result, error };
    });
    expect(answer.error).toBeUndefined();
    if (batch) expect(answer.result.id ?? answer.result).toBeTruthy();
    else expect(answer.result).toBe(hash);
    await checkDraft();
    const activity = await context.newPage();
    await activity.goto("chrome-extension://" + id + "/index.html");
    await expect.poll(() =>
      activity.evaluate(async ({ ownerAddress, hash }) => {
        const { items } = await chrome.runtime.sendMessage({ type: "getTxHistoryPage", ownerAddress });
        return items.filter((row: { txHash?: string }) => row.txHash === hash).length;
      }, { ownerAddress: source, hash }),
    ).toBe(1);
    const stored = await worker.evaluate(async () => (await chrome.storage.local.get("accounts")).accounts);
    expect(stored[0].rescueLastRecipient).toBeUndefined();
    expect(stored[1].rescueLastRecipient).toBe(recipient);
    expect(stored[1]).not.toHaveProperty("lastRescue");
    expect(stored[1].rescueWindows[1].requestId).toBeTruthy();
    expect(await worker.evaluate(() => (globalThis as any).sent)).toBe(1);
    console.log("Verified sponsored " + mode + " with appended claim and private relay response");
  } catch (error) {
    if (!popup.isClosed()) console.error((await popup.locator("body").innerText()).slice(-1250));
    throw error;
  }
}
