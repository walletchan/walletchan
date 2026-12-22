/** Run against a fresh build in a disposable offline Chrome profile. No real RPC or relay. */
import { chromium, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getAddress, keccak256, parseTransaction, recoverTransactionAddress, zeroAddress, type Hex } from "viem";
import { FLASHBOTS_RESCUE_RELAY } from "../src/constants/externalUrls";
import { checkSameSeedSource, checkRescueSource } from "./rescue-source-qa";
import { checkContractRecipient, checkRecipientPicker } from "./rescue-recipient-qa";
import { requestTarget } from "../src/chrome/rescue/sponsoredTypes";
import { contracts, runtimeHashes } from "../src/chrome/rescue/contracts";
import { completeOnboarding, getOnboardingPage, waitForExtensionWorker } from "./extension-runtime-qa-support";

type SerializedRescue = `0x04${string}`;
type OfflineRelay = typeof globalThis & {
  simulated: Promise<SerializedRescue>;
  respond: (hash: Hex) => void;
  sent: number;
};

async function run() {
  const build = resolve("build");
  const dir = process.env.WALLETCHAN_RESCUE_RUNTIME;
  if (!dir) throw Error("Provide the pinned runtime fixture directory");
  const codes: Record<string, string> = {};
  for (const key of Object.keys(contracts) as (keyof typeof contracts)[]) {
    const code = readFileSync(resolve(dir, key), "utf8").trim() as Hex;
    expect(keccak256(code)).toEqual(runtimeHashes[key]);
    codes[contracts[key].toLowerCase()] = code;
  }
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: true,
    viewport: { width: 360, height: 680 },
    offline: true,
    args: [
      "--disable-extensions-except=" + build,
      "--load-extension=" + build,
      "--host-resolver-rules=MAP * ~NOTFOUND",
    ],
  });
  try {
    const worker = await waitForExtensionWorker(context);
    const extensionId = new URL(worker.url()).hostname;
    const onboarding = await getOnboardingPage(context, extensionId);
    const sameSeed = process.argv.includes("--same-seed");
    await completeOnboarding(onboarding, sameSeed || process.argv.includes("--seed-payer") ? "seedPhrase" : "privateKey");
    const page = await context.newPage();
    const walletUrl = "chrome-extension://" + extensionId + "/index.html";
    await page.goto(walletUrl);
    await page.getByRole("button", { name: "More", exact: true }).click({ timeout: 15000 });
    const tabCount = context.pages().length;
    await page.getByText("Rescue funds", { exact: true }).click();
    page.on("pageerror", (e) => console.error(e.message));
    await expect(page).toHaveURL(walletUrl + "#rescue");
    expect(context.pages()).toHaveLength(tabCount);
    if (sameSeed) await checkSameSeedSource(page);
    else await checkRescueSource(page);
    const accounts = await page.evaluate(() => chrome.runtime.sendMessage({ type: "getAccounts" }));
    expect(accounts).toHaveLength(2);
    const [payer, source] = accounts;
    expect(source.compromised).toBe(true);
    expect(payer.compromised).toBeUndefined();
    const active = await page.evaluate(() => chrome.runtime.sendMessage({ type: "getActiveAccount" }));
    expect(active.id).toBe(payer.id);
    // Keep the rescue draft open while exercising account settings in a second wallet.
    const home = await context.newPage();
    await home.goto(walletUrl);
    await home.getByRole("button", { name: "Send", exact: true }).click({ timeout: 15000 });
    await home.getByPlaceholder("Address, name or contact").fill(source.address, { timeout: 10000 });
    await home.getByText(/Compromised recipient/).waitFor({ timeout: 10000 });
    await home.goto(walletUrl);
    await home.getByRole("button", { name: "Choose account" }).click();
    await home.getByText("Compromised", { exact: true }).waitFor({ timeout: 10000 });
    await home.getByRole("button", { name: /^Settings for Exposed wallet/ }).click({ timeout: 10000 });
    await home.getByText("Remove compromised flag", { exact: true }).waitFor({ timeout: 10000 });
    const contractRecipient = process.argv.includes("--contract-recipient");
    const bridge = process.argv.includes("--bridge");
    // For bridges, only the receiving network has a contract at this address.
    const localContract = contractRecipient && !bridge;
    if (process.argv.includes("--delegated")) {
      codes[payer.address.toLowerCase()] = "0xef0100" + "7".repeat(40);
      codes["0x" + "3".repeat(40)] = "0xef0100" + "8".repeat(40);
    }
    if (localContract) codes["0x" + "3".repeat(40)] = "0x60006000f3";
    await worker.evaluate((codes) => {
      Object.assign(globalThis, { rescueCodes: codes });
      globalThis.fetch = async (_url, init) => {
        const body = JSON.parse(String(init?.body || "{}"));
        if (Array.isArray(body)) {
          const responses = await Promise.all(body.map(async (entry) => {
            const response = await globalThis.fetch(_url, { ...init, body: JSON.stringify(entry) });
            return response.json();
          }));
          return Response.json(responses);
        }
        const { id, method, params } = body;
        let result: unknown;
        switch (method) {
          case "eth_chainId":
            result = "0x1";
            break;
          case "eth_maxPriorityFeePerGas":
            result = "0x186a0";
            break;
          case "eth_getBlockByNumber":
            result = {
              number: "0x100",
              baseFeePerGas: "0x3b9aca00",
              timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16),
              transactions: [],
            };
            break;
          case "eth_getTransactionReceipt":
            result = null;
            break;
          case "eth_blockNumber":
            result = "0x100";
            break;
          case "eth_getTransactionCount":
            result = "0x0";
            break;
          case "eth_getBalance":
            result = "0xde0b6b3a7640000";
            break;
          case "eth_getCode":
            result = codes[params[0].toLowerCase()] ?? "0x";
            break;
          default:
            throw Error("Offline QA blocks " + method);
        }
        return Response.json({ id, jsonrpc: "2.0", result });
      };
    }, codes);
    if (sameSeed) {
      await page.getByRole("checkbox", { name: "Select ETH", exact: true }).press("Space");
      await page.getByRole("button", { name: "Review rescue", exact: true }).click();
      await expect(page.getByText(/The recipient and gas payer share/)).toBeVisible();
      await page.getByRole("button", { name: "Go back", exact: true }).click();
    }
    if (["--recipient", "--public", "--inventory", "--nfts", "--fees"].some((flag) => process.argv.includes(flag))) {
      await page.evaluate((bsc) => {
        const original = window.fetch;
        window.fetch = async (url, init) => {
          if (!String(url).includes("/portfolio?")) return original(url, init);
          const tokens = (bsc ? [1, 8453, 56] : [1, 8453]).map((chainId) => ({
            chainId, symbol: chainId === 56 ? "BNB" : "ETH", name: chainId === 56 ? "BNB" : "Ether",
            contractAddress: "native", decimals: 18,
            balance: "1000000000000000000", balanceFormatted: "1", priceUsd: 1200, valueUsd: 1200,
          }));
          return Response.json({ tokens, defiPositions: [], totalValueUsd: tokens.length * 1200 });
        };
      }, process.argv.includes("--bsc"));
    }
    if (process.argv.includes("--fees")) {
      const { checkFees } = await import("./rescue-fees-qa");
      return await checkFees(page, worker, payer.address);
    }
    if (process.argv.includes("--nfts")) {
      const { checkNfts } = await import("./rescue-nft-qa");
      return await checkNfts(page, payer.address, source.address, worker);
    }
    if (process.argv.includes("--inventory")) {
      const { checkInventory } = await import("./rescue-inventory-qa");
      return await checkInventory(page, home, payer.address, worker);
    }
    if (process.argv.includes("--recipient")) {
      return await checkRecipientPicker(page, payer.address, source.address);
    }
    const installRelay = async () => {
      // Disposable keys only. Test the worker's real serialization and receipt
      // bookkeeping while intercepting both relay methods entirely in memory.
      await worker.evaluate((relay) => {
        const qa = globalThis as OfflineRelay;
        const rpc = qa.fetch;
        let capture: (tx: SerializedRescue) => void;
        let raw: SerializedRescue;
        qa.sent = 0;
        qa.simulated = new Promise<SerializedRescue>((resolve) => {
          capture = resolve;
        });
        const response = new Promise<Hex>((resolve) => {
          qa.respond = resolve;
        });
        qa.fetch = async (url, init) => {
          if (url !== relay) return rpc(url, init);
          const { id, method, params } = JSON.parse(String(init?.body));
          if (method === "eth_callBundle") {
            if (!params[0].txs[0].startsWith("0x04")) throw Error("Expected a type-4 rescue");
            raw = params[0].txs[0];
            capture(raw);
            const txHash = await response;
            return Response.json({
              id,
              jsonrpc: "2.0",
              result: {
                stateBlockNumber: 256,
                results: [{ txHash, gasUsed: 180000 }],
              },
            });
          }
          if (method === "eth_sendPrivateTransaction" && params[0].tx === raw) {
            qa.sent++;
            return Response.json({ id, jsonrpc: "2.0", result: await response });
          }
          throw Error("Unexpected relay request");
        };
      }, FLASHBOTS_RESCUE_RELAY);
    };
    if (process.argv.includes("--public")) {
      const { checkPublicRescue } = await import("./rescue-public-qa");
      await installRelay();
      return await checkPublicRescue(page, worker, payer.address, source.id);
    }
    const selection = {
      sourceId: source.id,
      payerId: payer.id,
      recipient: sameSeed ? payer.address : "0x" + "3".repeat(40),
      remember: true,
      assets: [{ kind: "native", token: zeroAddress, id: "0" }],
    };
    const getReview = () => page.evaluate(
      (selection) => chrome.runtime.sendMessage({ type: "reviewRescue", selection }),
      selection,
    );
    const confirmReview = (id: string, acknowledgeContract?: boolean) =>
      page.evaluate(
        (params) => chrome.runtime.sendMessage({ type: "confirmRescue", ...params }),
        { id, acknowledgeContract },
      );
    if (localContract) {
      await checkContractRecipient(page, selection.recipient);
      const initial = await getReview();
      expect(initial.success, initial.error).toBe(true);
      expect(initial.result.contractRecipient).toBe(true);
      expect((await confirmReview(initial.result.id)).error).toContain("Confirm the smart contract recipient");
    }
    if (process.argv.includes("--delegated") || localContract) {
      const addresses = [selection.recipient];
      if (process.argv.includes("--delegated")) addresses.push(payer.address.toLowerCase());
      for (const address of addresses) {
        const initial = await getReview();
        expect(initial.success, initial.error).toBe(true);
        const changeCode = (code: string) => worker.evaluate(({ address, code }) => {
          const fixture = globalThis as typeof globalThis & { rescueCodes: Record<string, string> };
          fixture.rescueCodes[address] = code;
        }, { address, code });
        await changeCode("0xef0100" + "9".repeat(40));
        const changed = await confirmReview(initial.result.id, localContract);
        expect(changed.success).toBe(false);
        expect(changed.error).toContain("delegation changed");
        await changeCode(codes[address]);
      }
    }
    const review = await getReview();
    expect(review.success, review.error).toBe(true);
    expect(review.result.assets[0].amount).toBe("1000000000000000000");
    expect(review.result.contractRecipient).toBe(localContract);
    const edited = await page.evaluate((reviewId) => chrome.runtime.sendMessage({
      type: "reviewRescue", reviewId, fees: "fast",
    }), review.result.id);
    expect(edited.success, edited.error).toBe(true);
    expect(edited.result.id).not.toBe(review.result.id);
    expect(edited.result.expires).toBe(review.result.expires);
    expect(edited.result.assets).toEqual(review.result.assets);
    expect((await confirmReview(review.result.id, localContract)).error).toContain("expired");
    const confirm = () => confirmReview(edited.result.id, localContract);
    const blocked = await confirm();
    expect(blocked.success).toBe(false);
    expect(blocked.error).toContain("simulate");
    expect((await confirm()).error).toContain("expired");
    const stale = await page.evaluate(
      (selection) => chrome.runtime.sendMessage({ type: "reviewRescue", selection }),
      selection,
    );
    expect(stale.success, stale.error).toBe(true);
    await home.getByText("Remove compromised flag", { exact: true }).click();
    await home.getByRole("button", { name: "Remove flag", exact: true }).click();
    await expect
      .poll(async () => {
        const rows = await home.evaluate(() => chrome.runtime.sendMessage({ type: "getAccounts" }));
        return rows[1].compromised;
      })
      .toBeUndefined();
    const rejected = await page.evaluate(
      (selection) => chrome.runtime.sendMessage({ type: "reviewRescue", selection }),
      selection,
    );
    expect(rejected.success).toBe(false);
    const restored = await page.evaluate(
      (accountId) => chrome.runtime.sendMessage({ type: "setCompromised", accountId, enabled: true }),
      source.id,
    );
    expect(restored.success).toBe(true);
    const staleResult = await page.evaluate(
      (id) => chrome.runtime.sendMessage({ type: "confirmRescue", id }),
      stale.result.id,
    );
    expect(staleResult.error).toContain("expired");
    await installRelay();
    if (process.argv.includes("--dapp") || process.argv.includes("--batch")) {
      const { checkSponsoredProvider } = await import("./rescue-provider-qa");
      await checkSponsoredProvider(
        context,
        worker,
        page,
        source.id,
        source.address,
        payer.address,
        process.argv.includes("--batch") ? "batch" : "dapp",
      );
      return;
    }
    const quoted = bridge || process.argv.includes("--swap");
    const internal = quoted || process.argv.includes("--send") || process.argv.includes("--multi");
    let next;
    if (internal) {
      await page.evaluate(
        (accountId) => chrome.runtime.sendMessage({ type: "setActiveAccount", accountId }),
        source.id,
      );
      const tx = {
        from: source.address,
        to: selection.recipient,
        chainId: 1,
        data: "0x",
        value: "0xde0b6b3a7640000",
      };
      let target: ReturnType<typeof requestTarget> | { kind: string; entries: unknown[] };
      if (quoted) {
        const { quotedTarget } = await import("./rescue-route-qa");
        target = await quotedTarget(page, worker, source.address, selection.recipient, bridge, contractRecipient);
      } else if (process.argv.includes("--send")) {
        const started = await page.evaluate(
          (tx) =>
            chrome.runtime.sendMessage({ type: "initiateTransfer", tx, chainName: "Ethereum", tokenName: "ETH" }),
          tx,
        );
        expect(started.success, started.error).toBe(true);
        const requests = await page.evaluate(() => chrome.runtime.sendMessage({ type: "getPendingTxRequests" }));
        expect(requests).toHaveLength(1);
        expect(requests[0].id).toBe(started.txId);
        target = requestTarget(requests[0]);
      } else {
        target = {
          kind: "swap",
          entries: [
            {
              tx,
              origin: "Send ETH",
              favicon: null,
              rescueOutput: {
                recipient: selection.recipient,
                token: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
                minimum: "1000000000000000000",
                chainId: 1,
              },
            },
          ],
        };
      }
      const requestReview = () =>
        page.evaluate((selection) => chrome.runtime.sendMessage({ type: "reviewSponsoredRescue", selection }), {
          sourceId: source.id,
          payerId: payer.id,
          chainId: 1,
          remember: true,
          target,
        });
      if (bridge) {
        const wrongChain = await requestReview();
        expect(wrongChain.success).toBe(false);
        expect(wrongChain.error).toContain("destination network");
        expect(await worker.evaluate(() => (globalThis as OfflineRelay).sent)).toBe(0);
      }
      if (bridge && contractRecipient) {
        const initial = await requestReview();
        expect(initial.success, initial.error).toBe(true);
        expect(initial.result.contractRecipient).toBe(true);
        expect((await confirmReview(initial.result.id)).error).toContain("Confirm the smart contract recipient");
        const staleBridge = await requestReview();
        await worker.evaluate(() => { Object.assign(globalThis, { bridgeCode: "0x6000" }); });
        expect((await confirmReview(staleBridge.result.id, true)).error).toContain("Recipient code changed");
        expect(await worker.evaluate(() => (globalThis as OfflineRelay).sent)).toBe(0);
      }
      next = await requestReview();
    } else {
      next = await page.evaluate(
        (selection) => chrome.runtime.sendMessage({ type: "reviewRescue", selection }),
        selection,
      );
    }
    expect(next.success, next.error).toBe(true);
    expect(next.result.contractRecipient).toBe(contractRecipient);
    const submission = confirmReview(next.result.id, contractRecipient);
    const raw = await Promise.race([
      worker.evaluate(() => (globalThis as OfflineRelay).simulated),
      submission.then((): never => {
        throw Error("Submission settled before simulation");
      }),
    ]);
    const tx = parseTransaction(raw);
    expect(tx.type).toBe("eip7702");
    expect(tx.to?.toLowerCase()).toBe(contracts.DelegationManager.toLowerCase());
    expect((await recoverTransactionAddress({ serializedTransaction: raw })).toLowerCase()).toBe(
      payer.address.toLowerCase(),
    );
    const hash = keccak256(raw);
    await worker.evaluate((hash) => (globalThis as OfflineRelay).respond(hash), hash);
    const sent = await submission;
    expect(sent.success, sent.error).toBe(true);
    expect(sent.result.accepted).toBe(true);
    expect(sent.result.txIds).toHaveLength(1);
    if (internal) {
      expect(await page.evaluate(() => chrome.runtime.sendMessage({ type: "getPendingTxRequests" }))).toHaveLength(0);
    }
    expect(await worker.evaluate(() => (globalThis as OfflineRelay).sent)).toBe(1);
    const persisted = await worker.evaluate(async () => (await chrome.storage.local.get("accounts")).accounts);
    expect(persisted[1]).not.toHaveProperty("lastRescue");
    expect(persisted[1].rescueWindows[1]).toEqual({
      payer: getAddress(payer.address),
      expires: expect.any(Number),
      ...(process.argv.includes("--send") && { requestId: sent.result.txIds[0] }),
    });
    expect(JSON.stringify(persisted)).not.toContain(hash);
    expect(persisted[1].rescuePayerId).toBe(payer.id);
    expect(JSON.stringify(persisted).includes(raw)).toBe(false);
    const duplicate = await page.evaluate(
      (selection) => chrome.runtime.sendMessage({ type: "reviewRescue", selection }),
      selection,
    );
    expect(duplicate.error).toContain("previous rescue submission");
    // Relay acceptance must not show success until both the canonical receipt
    // and the recipient change have been independently checked.
    const status = () =>
      page.evaluate(
        (args) => chrome.runtime.sendMessage({ type: "rescueStatus", ...args }),
        { accountId: source.id, chainId: 1, hash },
      );
    await worker.evaluate(
      ({ hash, payer, manager }) => {
        const qa = globalThis as typeof globalThis & { received?: boolean };
        const blockHash = "0x" + "12".repeat(32);
        const rpc = qa.fetch;
        qa.fetch = async (url, init) => {
          const { id, method } = JSON.parse(String(init?.body || "{}"));
          let result: unknown;
          if (method === "eth_getTransactionReceipt") {
            result = {
              status: "0x1",
              transactionHash: hash,
              from: payer,
              to: manager,
              blockNumber: "0x101",
              blockHash,
              transactionIndex: "0x0",
              gasUsed: "0x30000",
              cumulativeGasUsed: "0x30000",
              effectiveGasPrice: "0x3b9aca00",
              logs: [],
              type: "0x4",
            };
          } else if (method === "eth_blockNumber") result = "0x103";
          else if (method === "eth_getBlockByNumber") result = { number: "0x101", hash: blockHash, transactions: [] };
          else if (method === "eth_getBalance" && qa.received) result = "0x1bc16d674ec80000";
          else return rpc(url, init);
          return Response.json({ id, jsonrpc: "2.0", result });
        };
      },
      { hash, payer: payer.address, manager: contracts.DelegationManager },
    );
    const unverified = await status();
    expect(unverified.success, unverified.error).toBe(true);
    if (bridge) {
      expect(unverified.result.status).toBe("Transaction included · verify the outcome in Activity");
      console.log("Passed offline bridge approval. Inclusion did not imply bridge delivery.");
      return;
    }
    expect(unverified.result.status).toBe("Included · check destination balances");
    await worker.evaluate(() => {
      Object.assign(globalThis, { received: true });
    });
    expect((await status()).result.status).toBe("Assets received");
    if (!internal) {
      const item = () => page.evaluate((txId) =>
        chrome.runtime.sendMessage({ type: "getTxHistoryItem", txId }), sent.result.txIds[0]);
      await expect.poll(async () => (await item()).status, { timeout: 10000 }).toBe("success");
      expect(await item()).toMatchObject({
        txHash: hash, accountId: source.id, rescueMeta: { recipient: getAddress(selection.recipient), payer: getAddress(payer.address) },
      });
    }
    console.log(
      "Passed offline account selection, review, failed simulation, flag reset, mock relay submission, receipt and duplicate checks",
    );
  } finally {
    await context.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
