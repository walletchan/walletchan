import { expect, type Page, type Worker } from "@playwright/test";
import { checkRescueActivity, openRescueActivity } from "./rescue-activity-qa";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { keccak256, parseTransaction, recoverTransactionAddress, type Hex } from "viem";
import { contracts, matchesRescueRuntime } from "../src/chrome/rescue/contracts";
import { BNB_RESCUE_BUILDER, BUILT_IN_CHAIN_URLS, FLASHBOTS_RESCUE_RELAY } from "../src/constants/externalUrls";

export type Fixture = typeof globalThis & {
  customSent: Hex[];
  limitBaseOnce?: boolean;
  lowPayer?: string;
  failEthereumOnce?: 429 | 403;
  ethereumChecks?: number;
  replacementChecks?: number;
  simulated: Promise<`0x04${string}`>;
  respond: (hash: Hex) => void;
  sent: number;
  publicRescue: { calls: number; sent: Hex[]; outerSignature: boolean };
};

// Simulate the configured Base RPC entirely in memory in the offline profile.
// Return a wrong hash so the UI must track the local hash with no retry.
export async function checkPublicRescue(page: Page, worker: Worker, payer: string, sourceId: string) {
  const dir = process.env.WALLETCHAN_RESCUE_NETWORKS;
  if (!dir) throw Error("Provide Base runtime fixtures in WALLETCHAN_RESCUE_NETWORKS");
  const codes: Record<string, Hex> = {};
  for (const key of Object.keys(contracts) as (keyof typeof contracts)[]) {
    const code = readFileSync(resolve(dir, "base-" + key), "utf8").trim() as Hex;
    expect(matchesRescueRuntime(key, 8453, code)).toBe(true);
    codes[contracts[key].toLowerCase()] = code;
  }
  await worker.evaluate(
    ({ codes, endpoint }) => {
      const rpc = globalThis.fetch;
      const fixture = globalThis as Fixture;
      fixture.publicRescue = { calls: 0, sent: [], outerSignature: false };
      const state = fixture.publicRescue;
      globalThis.fetch = async (url, init) => {
        if (fixture.lowPayer) {
          const { id, method, params } = JSON.parse(String(init?.body));
          if (method === "eth_getBalance" && params[0].toLowerCase() === fixture.lowPayer)
            return Response.json({ id, jsonrpc: "2.0", result: "0x1" });
        }
        const replacement = new URL(String(url)).hostname === "replacement-base.example";
        if (!replacement && new URL(String(url)).href !== new URL(endpoint).href) {
          if (JSON.parse(String(init?.body)).method === "eth_chainId") {
            fixture.ethereumChecks = (fixture.ethereumChecks ?? 0) + 1;
            if (fixture.failEthereumOnce) {
              const status = fixture.failEthereumOnce;
              fixture.failEthereumOnce = undefined;
              return Response.json({ error: { message: "Unavailable" } }, { status });
            }
          }
          return rpc(url, init);
        }
        if (fixture.limitBaseOnce) {
          fixture.limitBaseOnce = false;
          return Response.json({ error: { code: -32005, message: "Limited" } }, { status: 429 });
        }
        const { id, method, params } = JSON.parse(String(init?.body));
        let result: unknown;
        switch (method) {
          case "eth_chainId":
            if (replacement) fixture.replacementChecks = (fixture.replacementChecks ?? 0) + 1;
            result = "0x2105";
            break;
          case "eth_getCode":
            result = codes[params[0].toLowerCase()] ?? "0x";
            break;
          case "eth_maxPriorityFeePerGas":
            result = replacement ? "0x3b9aca00" : "0x186a0";
            break;
          case "eth_call": {
            const [call] = params;
            if (call?.authorizationList?.length !== 1) throw Error("Missing authorization");
            state.outerSignature = "r" in call || "s" in call || "v" in call || "yParity" in call;
            state.calls++;
            result = "0x";
            break;
          }
          case "eth_sendRawTransaction":
            state.sent.push(params[0]);
            result = "0x" + "a".repeat(64);
            break;
          case "eth_getTransactionReceipt":
            result = null;
            break;
          case "eth_blockNumber":
            result = "0x200";
            break;
          default:
            return rpc(url, init);
        }
        return Response.json({ id, jsonrpc: "2.0", result });
      };
    },
    { codes, endpoint: BUILT_IN_CHAIN_URLS[8453].rpc },
  );
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const checkHome = async (via: "brand" | "footer") => {
    const tabCount = page.context().pages().length;
    const walletUrl = page.url().split("#")[0];
    if (via === "brand") await button("WalletChan home").press("Enter");
    else await button("Go Home").click();
    await expect(page).toHaveURL(walletUrl);
    await expect(button("Send")).toBeVisible();
    await expect(page.locator("body")).toHaveClass(/fullscreen-mode/);
    expect(page.context().pages()).toHaveLength(tabCount);
  };
  const alternate = process.argv.includes("--switch-payer") ? await page.evaluate(() =>
    chrome.runtime.sendMessage({
      type: "addPrivateKeyAccount", privateKey: "0x" + "33".repeat(32), displayName: "Alternate payer",
    })) : undefined;
  if (alternate) expect(alternate.success, alternate.error).toBe(true);
  await page.getByPlaceholder("Address, name or contact").fill("0x" + "3".repeat(40));
  await button("Choose gas payer").click();
  await page.getByRole("menuitem").first().click();
  const remember = page.getByRole("checkbox", { name: "Use as default", exact: true });
  await expect(remember).toBeChecked();
  const saveDefault = !process.argv.includes("--no-default");
  if (!saveDefault) {
    await expect(page.getByRole("menu")).toHaveCount(0);
    await remember.press("Space");
    await expect(remember).not.toBeChecked();
  }
  await button("Scan assets").click();
  const warning = page.getByText(/Bots can see this transaction/);
  await page.getByRole("checkbox", { name: "Select ETH on Base", exact: true }).press("Space");
  await page.getByRole("checkbox", { name: "Select ETH", exact: true }).press("Space");
  await expect(page.getByText("2 selected · 2 networks")).toBeVisible();
  const useCustom = process.argv.includes("--custom-rpc");
  const bsc = process.argv.includes("--bsc");
  const chainId = bsc ? 56 : 1;
  const chainName = bsc ? "BNB Chain" : "Ethereum";
  const privateLabel = bsc ? "48 Club" : "Flashbots";
  const endpoint = bsc ? BNB_RESCUE_BUILDER : FLASHBOTS_RESCUE_RELAY;
  // A read endpoint saved in wallet Settings must not opt in to public submission.
  const walletRpc = "https://wallet-rpc.example";
  const resultRpc = await page.evaluate(({ rpcUrl, chainName, chainId }) => chrome.runtime.sendMessage({
    type: "updateNetwork", chainName, nextChainName: chainName, entry: { chainId, rpcUrl },
  }), { rpcUrl: walletRpc, chainName, chainId });
  expect(resultRpc.success).toBe(true);
  await button("RPC settings").click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  const search = drawer.getByPlaceholder("Network name or chain ID");
  await search.fill(String(chainId));
  const network = drawer.getByText(chainName, { exact: true });
  const privateHost = drawer.getByText(new URL(endpoint).hostname, { exact: true });
  const customHost = drawer.getByText(new URL(walletRpc).hostname, { exact: true });
  await expect(privateHost).toBeVisible();
  await expect(customHost).toHaveCount(0);
  await expect(drawer.getByText(privateLabel, { exact: true })).toBeVisible();
  for (const save of [false, true]) {
    await network.click();
    await expect(drawer.getByRole("tab", { name: "Private Mempool", selected: true })).toBeVisible();
    await expect(drawer.getByText(endpoint)).toBeVisible();
    await drawer.getByRole("tab", { name: "Custom RPC" }).click();
    await expect(drawer.getByText("This bypasses " + privateLabel, { exact: false })).toBeVisible();
    await expect(button("Save")).toBeDisabled();
    await drawer.getByText("Choose RPC endpoint").click();
    await page.getByRole("menuitem", { name: /Use wallet-rpc.example RPC endpoint/ }).click();
    await expect(button("Save")).toBeEnabled();
    await button(save ? "Save" : "Back to networks").click();
    await expect(drawer.getByText(save ? "Custom RPC" : privateLabel, { exact: true })).toBeVisible();
    await expect(network).toBeVisible();
    await expect(save ? customHost : privateHost).toBeVisible();
  }
  await network.click();
  await expect(drawer.getByRole("tab", { name: "Custom RPC", selected: true })).toBeVisible();
  if (useCustom) {
    await button("Close RPC settings").click();
    await expect(drawer).toHaveCount(0);
    const base = page.getByRole("checkbox", { name: "Select ETH on Base", exact: true });
    await base.press("Space");
    await expect(base).not.toBeChecked();
    const customCodes: Record<string, Hex> = {};
    if (bsc) {
      await page.getByRole("checkbox", { name: "Select ETH", exact: true }).press("Space");
      await page.getByRole("checkbox", { name: "Select BNB on BNB Chain", exact: true }).press("Space");
      for (const key of Object.keys(contracts) as (keyof typeof contracts)[]) {
        const code = readFileSync(resolve(dir, "bsc-" + key), "utf8").trim() as Hex;
        expect(matchesRescueRuntime(key, chainId, code)).toBe(true);
        customCodes[contracts[key].toLowerCase()] = code;
      }
    }
    await worker.evaluate(({ url, chainId, customCodes }) => {
      const fixture = globalThis as Fixture;
      fixture.customSent = [];
      const rpc = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        if (new URL(String(input)).href !== new URL(url).href) return rpc(input, init);
        const { id, method, params } = JSON.parse(String(init?.body));
        if (method === "eth_chainId") return Response.json({ id, jsonrpc: "2.0", result: "0x" + chainId.toString(16) });
        if (chainId === 56 && method === "eth_getCode")
          return Response.json({ id, jsonrpc: "2.0", result: customCodes[params[0].toLowerCase()] ?? "0x" });
        if (chainId === 56 && method === "eth_getBlockByNumber") {
          const block = await (await rpc(input, init)).json();
          block.result.baseFeePerGas = "0x0";
          return Response.json(block);
        }
        if (method === "eth_maxPriorityFeePerGas") return Response.json({ id, jsonrpc: "2.0", result: "0x186a0" });
        if (method === "eth_call") return Response.json({ id, jsonrpc: "2.0", result: "0x" });
        if (method === "eth_sendRawTransaction") {
          fixture.customSent.push(params[0]);
          return Response.json({ id, jsonrpc: "2.0", result: "0x" + "a".repeat(64) });
        }
        return rpc(input, init);
      };
    }, { url: walletRpc, chainId, customCodes });
    await button("Review rescue").click();
    await expect(page.getByText("wallet-rpc.example", { exact: true })).toBeVisible();
    if (process.argv.includes("--review-rpc")) {
      const route = button("RPC settings for " + chainName);
      await route.click();
      await drawer.getByRole("tab", { name: "Private Mempool" }).click();
      await button("Save").click();
      await expect(drawer).toHaveCount(0);
      await expect(route).toHaveText(privateLabel);
      await expect(warning).toHaveCount(0);
      await expect(button("Sign and rescue")).toBeEnabled();
      await route.click();
      await drawer.getByRole("tab", { name: "Custom RPC" }).click();
      await drawer.getByText("Choose RPC endpoint").click();
      await page.getByRole("menuitem", { name: /Use wallet-rpc.example RPC endpoint/ }).click();
      await button("Save").click();
      await expect(drawer).toHaveCount(0);
      await expect(route).toHaveText("wallet-rpc.example");
    }
    await expect(warning).toBeVisible();
    await expect(button("Sign and rescue")).toBeEnabled();
    await button("Sign and rescue").click();
    await expect(page.getByRole("heading", { name: "Rescue status" })).toBeVisible();
    const sent = await worker.evaluate(() => (globalThis as Fixture).customSent);
    expect(sent).toHaveLength(1);
    expect(parseTransaction(sent[0] as `0x04${string}`).chainId).toBe(chainId);
    expect(await worker.evaluate(() => (globalThis as Fixture).sent)).toBe(0);
    await checkHome("footer");
    console.log("Verified explicit " + chainName + " RPC submission in the offline profile");
    return;
  }
  await drawer.getByRole("tab", { name: "Private Mempool" }).click();
  await button("Save").click();
  await expect(drawer.getByText(privateLabel, { exact: true })).toBeVisible();
  await expect(privateHost).toBeVisible();
  await expect(customHost).toHaveCount(0);
  await search.fill("MegaETH");
  const mega = drawer.getByText("MegaETH", { exact: true });
  await expect(mega).toBeVisible();
  await mega.click();
  await expect(drawer.getByRole("button", { name: "Back to networks" })).toBeVisible();
  await button("Back to networks").click();
  await search.fill("8453");
  await expect(drawer.getByText("Public RPC", { exact: true })).toBeVisible();
  await drawer.getByText("Base", { exact: true }).click();
  await expect(drawer.getByRole("button", { name: "Back to networks" })).toBeVisible();
  await expect(drawer.getByText("RPC for reads and transactions")).toBeVisible();
  await button("Close RPC settings").click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByText("2 selected · 2 networks")).toBeVisible();
  const ethereum = page.getByRole("checkbox", { name: "Select ETH", exact: true });
  await ethereum.press("Space");
  await button("Review rescue").click();
  const assets = page.locator("section").filter({ has: page.getByRole("heading", { name: "Assets", exact: true }) }).last();
  await expect(assets.getByText("Base", { exact: true })).toBeVisible();
  await expect(assets.getByRole("note")).toContainText("Bots can see this transaction");
  await button("Go back").click();
  await ethereum.press("Space");
  const failNextReview = (status?: 429 | 403) => worker.evaluate((failEthereumOnce) => {
    Object.assign(globalThis, { limitBaseOnce: true, failEthereumOnce });
  }, status);
  await worker.evaluate((address) => { (globalThis as Fixture).lowPayer = address; }, payer.toLowerCase());
  await button("Review rescue").click();
  await expect(page.getByRole("heading", { name: "Review rescue", exact: true })).toBeVisible();
  const alert = page.getByRole("alert");
  await expect(alert).toHaveText("Base, Ethereum · The gas payer doesn’t have enough ETH. Choose another payer.");
  await expect(button("Gas fee on Base")).toBeEnabled();
  await expect(button("Gas fee on Ethereum")).toBeEnabled();
  await expect(button("Sign and rescue")).toHaveCount(0);
  await worker.evaluate(() => { delete (globalThis as Fixture).lowPayer; });
  await failNextReview(429);
  await button("Refresh").click();
  await expect(alert).toContainText(/Base, Ethereum · .*Too many requests/);
  expect((await alert.innerText()).match(/Too many requests/g)).toHaveLength(1);
  await failNextReview(403);
  await button("Refresh").click();
  await expect(alert).toContainText(/Ethereum · .*denied access/);
  if (process.argv.includes("--remove-network")) {
    await button("Ethereum error details").hover();
    await expect(page.getByRole("tooltip")).toContainText("The RPC denied access.");
    await button("Base error details").hover();
    await expect(page.getByRole("tooltip")).toHaveText([/Too many requests/]);
  }
  await expect(alert).toContainText(/Base · .*Too many requests/);
  expect((await alert.innerText()).split("\n")).toHaveLength(2);
  await failNextReview();
  await button("Refresh").click();
  await expect(alert).toContainText(/Base · .*Too many requests/);
  await expect(alert).not.toContainText("Ethereum");
  await expect(button("Refresh")).toBeEnabled();
  const ethereumChecks = await worker.evaluate(() => (globalThis as Fixture).ethereumChecks);
  expect(ethereumChecks).toBeTruthy();
  if (process.argv.includes("--remove-network")) {
    const { checkRemoval } = await import("./rescue-removal-qa");
    await checkRemoval(page, worker);
    const raw = await submitWithFlashbots(page, worker);
    expect(parseTransaction(raw).maxPriorityFeePerGas).toBe(2250000000n);
    expect(await worker.evaluate(() => (globalThis as Fixture).publicRescue.sent)).toEqual([]);
    expect(await worker.evaluate(() => (globalThis as Fixture).sent)).toBe(1);
    console.log("Verified network error tooltips, removal and offline submission of only the retained transaction");
    return;
  }
  await button("Refresh").click();
  await expect(button("Sign and rescue")).toBeEnabled();
  expect(await worker.evaluate(() => (globalThis as Fixture).ethereumChecks)).toBe(ethereumChecks);
  await expect(page.getByText("Public RPC", { exact: true })).toBeVisible();
  await expect(warning).toBeVisible();
  await expect(page.getByText(/Max execution fee|L1 data fees|Each network settles independently/)).toHaveCount(0);
  await expect(page.getByText("Flashbots", { exact: true })).toBeVisible();
  await expect(page.getByText(/2 transactions/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Assets", exact: true })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Rescue accounts" })).toHaveCount(1);
  const fees = page.getByRole("group", { name: "Rescue fees" });
  await expect(fees.getByText("Gas payer", { exact: true })).toHaveCount(1);
  await expect(fees.getByText("Ethereum", { exact: true })).toBeVisible();
  await expect(fees.getByText("Base", { exact: true })).toBeVisible();
  if (process.argv.includes("--review-rpc")) {
    const route = button("RPC settings for Base");
    const baseFee = button("Gas fee on Base");
    // 250k estimated gas at 1 gwei plus the current RPC tip, ETH at $1,200.
    await expect(baseFee).toContainText("~$0.30");
    await route.click();
    await expect(drawer.getByRole("heading", { name: "Base" })).toBeVisible();
    await expect(drawer.getByText("RPC for reads and transactions")).toBeVisible();
    await drawer.getByTitle(BUILT_IN_CHAIN_URLS[8453].rpc, { exact: true }).click({ timeout: 5000 });
    await page.getByText("Add new RPC endpoint", { exact: true }).click();
    await drawer.getByPlaceholder("https://rpc.example.com/path/to/endpoint").fill("https://replacement-base.example");
    await button("Add endpoint").click();
    // The offline browser cannot probe the fake URL. The worker is stubbed above.
    await button("Use anyway").click();
    await expect(drawer).toHaveCount(0);
    await expect(baseFee).toContainText("~$0.60");
    await expect(button("Sign and rescue")).toBeEnabled();
    expect(await worker.evaluate(() => (globalThis as Fixture).replacementChecks)).toBe(1);
    expect(await worker.evaluate(() => (globalThis as Fixture).ethereumChecks)).toBe(ethereumChecks);
    await route.click();
    await button("Close RPC settings").click();
    await expect(drawer).toHaveCount(0);
    expect(await worker.evaluate(() => (globalThis as Fixture).replacementChecks)).toBe(1);
  }
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(button("Sign and rescue")).toBeEnabled();
  await button("Sign and rescue").dispatchEvent("click", { detail: 2 });
  await expect(button("Sign and rescue")).toBeEnabled();
  await button("Go back").click();
  await expect(page.getByRole("checkbox", { name: "Select ETH", exact: true })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Select ETH on Base", exact: true })).toBeChecked();
  await button("Review rescue").click();
  await expect(button("Sign and rescue")).toBeEnabled();
  expect(await worker.evaluate(() => (globalThis as Fixture).publicRescue.sent.length)).toBe(0);
  expect(await worker.evaluate(() => (globalThis as Fixture).sent)).toBe(0);
  if (alternate) {
    await button("Choose gas payer").click();
    await page.getByRole("menuitem").filter({ hasText: "Alternate payer" }).click();
    await expect(remember).toBeChecked();
    await expect(button("Sign and rescue")).toBeEnabled();
    if (!saveDefault) await remember.press("Space");
    await expect(remember).toBeChecked({ checked: saveDefault });
  }
  if (process.argv.includes("--review-gas")) {
    const base = button("Gas fee on Base");
    const eth = button("Gas fee on Ethereum");
    const calls = () => worker.evaluate(() => {
      const { ethereumChecks, replacementChecks } = globalThis as Fixture;
      return [ethereumChecks, replacementChecks];
    });
    const before = await calls();
    await eth.click();
    await page.getByRole("button", { name: /^Fast/ }).click();
    await expect(eth).toContainText("Fast");
    await expect(base).toContainText("Normal");
    await base.click();
    await page.getByRole("button", { name: /^Custom Edit/ }).click();
    const limit = page.getByLabel("Gas limit", { exact: true });
    await limit.fill("0");
    await expect(button("Set")).toBeDisabled();
    await button("Cancel").click();
    await page.getByRole("button", { name: /^Custom Edit/ }).click();
    await expect(limit).toHaveValue("325000");
    await limit.fill("600000");
    await page.getByLabel("Priority fee", { exact: true }).fill("0.25");
    const max = page.getByLabel("Max fee", { exact: true });
    await expect(max).toHaveValue("1.75");
    await max.hover();
    await button("Edit Max Fee manually").click();
    await max.fill("1.1");
    await expect(button("Set")).toBeDisabled();
    await max.fill("1.75");
    await button("Set").click();
    await expect(base).toContainText("Custom");
    await expect(base).toContainText("~$0.38");
    await base.click();
    await expect(page.getByText("Maximum · 0.00105 ETH")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(eth).toContainText("Fast");
    await expect(button("Sign and rescue")).toBeEnabled();
    expect(await calls()).toEqual(before);
  }
  if (process.argv.includes("--partial")) {
    // Change only Ethereum after review. Base still has the original destination.
    await worker.evaluate(() => {
      const fixture = globalThis as typeof globalThis & { rescueCodes: Record<string, string> };
      fixture.rescueCodes["0x" + "3".repeat(40)] = "0x60006000f3";
    });
    await button("Sign and rescue").click();
    await expect(page.getByRole("heading", { name: "Rescue status" })).toBeVisible();
    await expect(page.getByText(/delegation changed/)).toBeVisible();
    await expect(page.getByText(/Submission uncertain/)).toBeVisible();
    expect(await worker.evaluate(() => (globalThis as Fixture).sent)).toBe(0);
    const sent = await worker.evaluate(() => (globalThis as Fixture).publicRescue.sent);
    expect(sent).toHaveLength(1);
    await checkRescueActivity(page, sourceId, alternate?.account.address ?? payer, sent[0]);
    await checkHome("footer");
    console.log("Verified independent outcomes after one recipient changed");
    return;
  }
  const second = await submitWithFlashbots(page, worker);
  await expect(button("Review next")).toHaveCount(0);
  await expect(page.getByText(/Submission uncertain/)).toBeVisible();
  await expect(page.getByText("Awaiting inclusion", { exact: true })).toHaveCount(2);
  await expect(page.getByRole("link", { name: new RegExp(keccak256(second).slice(0, 8)) })).toBeVisible();
  expect(await worker.evaluate(() => (globalThis as Fixture).sent)).toBe(1);
  const state = await worker.evaluate(() => (globalThis as Fixture).publicRescue);
  expect(state.calls).toBe(1);
  expect(state.outerSignature).toBe(false);
  expect(state.sent).toHaveLength(1);
  const [raw] = state.sent;
  expect(parseTransaction(raw).chainId).toBe(8453);
  await checkRescueActivity(page, sourceId, alternate?.account.address ?? payer, raw, second);
  if (process.argv.includes("--review-gas")) {
    expect(parseTransaction(raw)).toMatchObject({
      gas: 600000n, maxFeePerGas: 1750000000n, maxPriorityFeePerGas: 250000000n,
    });
    expect(parseTransaction(second)).toMatchObject({
      gas: 325000n, maxFeePerGas: 4250000000n, maxPriorityFeePerGas: 2250000000n,
    });
  }
  expect(
    (await recoverTransactionAddress({ serializedTransaction: raw as `0x04${string}` })).toLowerCase(),
  ).toBe((alternate?.account.address ?? payer).toLowerCase());
  const result = await page.evaluate(
    (args) => chrome.runtime.sendMessage({ type: "rescueStatus", ...args }),
    { accountId: sourceId, chainId: 8453, hash: keccak256(raw) },
  );
  expect(result.result).toEqual({ status: "Awaiting inclusion" });
  const wrongChain = await page.evaluate(
    (args) => chrome.runtime.sendMessage({ type: "rescueStatus", ...args }),
    { accountId: sourceId, chainId: 8453, hash: keccak256(second) },
  );
  expect(wrongChain.result).toEqual({ status: "Check Activity for confirmation." });
  const stored = await worker.evaluate(async () => (await chrome.storage.local.get("accounts")).accounts);
  expect(JSON.stringify(stored)).not.toContain("lastRescue");
  expect(JSON.stringify(stored)).not.toContain(keccak256(raw));
  expect(JSON.stringify(stored)).not.toContain(keccak256(second));
  await expect(page.getByRole("link", { name: new RegExp(keccak256(raw).slice(0, 8)) })).toBeVisible();
  const saved = await page.evaluate(
    (id) => chrome.runtime.sendMessage({ type: "getAccounts" }).then((rows) =>
      rows.find((row: { id: string }) => row.id === id)?.rescuePayerId),
    sourceId,
  );
  expect(!!saved).toBe(saveDefault);
  if (alternate && saveDefault) expect(saved).toBe(alternate.account.id);
  await expect(button("Go Home")).toBeEnabled();
  await button("Back").click();
  await expect(page.getByRole("heading", { name: "Choose your accounts" })).toBeVisible();
  await expect(button("Check last rescue")).toHaveCount(0);
  // Reopen on Ethereum with an external destination to isolate the saved preference.
  await page.reload();
  await button("Get started").click();
  await expect(page.getByText("Exposed wallet", { exact: true })).toBeVisible();
  await expect(button("Check last rescue")).toHaveCount(0);
  await page.getByPlaceholder("Address, name or contact").fill("0x" + "3".repeat(40));
  const picker = button("Choose gas payer");
  if (saveDefault) {
    await expect(picker).toContainText(alternate ? "Alternate payer" : new RegExp(payer.slice(0, 6), "i"));
    await expect(remember).toHaveCount(0);
    await expect(button("Scan assets")).toBeEnabled();
    if (alternate) {
      await button("Scan assets").click();
      await page.getByRole("checkbox", { name: "Select ETH", exact: true }).press("Space");
      await button("Review rescue").click();
      await expect(picker).toContainText("Alternate payer");
      await expect(remember).toHaveCount(0);
      await picker.click();
      await page.getByRole("menuitem").first().click();
      await expect(remember).toBeChecked();
      await picker.click();
      await page.getByRole("menuitem").filter({ hasText: "Alternate payer" }).click();
      await expect(remember).toHaveCount(0);
    }
  } else {
    await expect(picker).toHaveText("Choose account");
    await expect(button("Scan assets")).toBeDisabled();
  }
  await checkHome("brand");
  await openRescueActivity(page, sourceId);
  console.log("Verified offline Base submission, payer preference and same-tab Home", { saveDefault });
}

async function submitWithFlashbots(page: Page, worker: Worker) {
  await page.getByRole("button", { name: "Sign and rescue", exact: true }).click();
  const second = await Promise.race([
    worker.evaluate(() => (globalThis as Fixture).simulated),
    page.getByRole("heading", { name: "Rescue status" }).waitFor({ timeout: 15000 })
      .then((): never => { throw Error("Expected a Flashbots simulation"); }),
  ]);
  expect(parseTransaction(second).chainId).toBe(1);
  await worker.evaluate((hash) => (globalThis as Fixture).respond(hash), keccak256(second));
  await expect(page.getByRole("heading", { name: "Rescue status" })).toBeVisible();
  return second;
}
