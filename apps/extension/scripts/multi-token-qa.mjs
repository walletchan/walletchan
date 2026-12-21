/** Run with dev:preview. Production forms, synthetic balances, quotes and submission transport. */
import { checkSendFooter } from "./ui-form-checks.mjs";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium, expect } from "@playwright/test";

const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
const base = process.env.PREVIEW_URL || "http://127.0.0.1:4317";
const output = await mkdtemp(path.join(os.tmpdir(), "walletchan-multi-"));
console.log(output);
const recipient = "0x1111111111222222222233333333334444444444";
const errors = [];

async function run(wallet, mode, width, theme) {
  const page = await browser.newPage({ viewport: { width, height: 675 } });
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(30000);
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(base).origin
    ? route.continue() : route.abort());
  page.on("pageerror", (error) => errors.push(error.message));
  const button = (name) => page.getByRole("button", { name });
  const shot = async (stage) => {
    await page.screenshot({ path: path.join(output, [wallet, mode, stage].join("-") + ".png") });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  };
  try {
    await page.route("**/src/preview/index.tsx*", (route) => route.fulfill({
      contentType: "application/javascript",
      body: `
        import React from '/node_modules/.vite/deps/react.js';
        import ReactDOMClient from '/node_modules/.vite/deps/react-dom_client.js';
        import { ThemeProvider, SELECTED_THEME_STORAGE_KEY } from '/src/theme/index.ts';
        import { NetworksProvider } from '/src/contexts/NetworksContext.tsx';
        import { installPreviewChrome } from '/src/preview/previewChrome.ts';
        import { getPreviewWallet, previewBaseUsdc } from '/src/preview/fixtures.ts';
        import { previewPortfolioResponse } from '/src/preview/previewEnvironment.ts';
        import Transfer from '/src/components/Transfer/TokenTransfer.tsx';
        import Swap from '/src/components/Swap/SwapView.tsx';
        import '/src/index.css';
        import '/src/preview/preview.css';
        installPreviewChrome();
        localStorage.setItem(SELECTED_THEME_STORAGE_KEY, '${theme}');
        await chrome.storage.local.set({ [SELECTED_THEME_STORAGE_KEY]: '${theme}' });
        document.body.classList.add('preview-canvas');
        // Portfolio responses require an HTTPS logo URL. Simulate the image
        // cache locally with the same packaged USDC artwork used by the picker.
        const usdc = previewPortfolioResponse.tokens.find(token => token.contractAddress === previewBaseUsdc);
        const sameNetwork = sessionStorage.getItem("sameNetwork") === "1";
        if (sameNetwork && '${mode}' === 'swap') {
          for (const [symbol, digit] of [['AERO', '1'], ['USDT', '2']]) {
            previewPortfolioResponse.tokens.push({ ...usdc, name: symbol, symbol,
              contractAddress: '0x' + digit.repeat(40), balance: '0.5', balanceFormatted: '0.5',
              priceUsd: 1, valueUsd: 0.5, logoUrl: undefined });
          }
        }
        const icon = new Image();
        icon.src = usdc.logoUrl;
        await icon.decode();
        const canvas = document.createElement('canvas');
        canvas.width = icon.naturalWidth;
        canvas.height = icon.naturalHeight;
        canvas.getContext('2d').drawImage(icon, 0, 0);
        const usdcRaster = canvas.toDataURL();
        usdc.logoUrl = new URL(usdc.logoUrl, 'https://example.com').href;
        const account = getPreviewWallet('privateKey');
        const transport = chrome.runtime.sendMessage;
        const rpc = window.fetch;
        window.fetch = async (url, init) => {
          if ('${wallet}' !== 'privateKey' && init?.body?.includes?.('eth_getCode')) {
            const req = JSON.parse(init.body);
            return Response.json({ id: req.id, jsonrpc: '2.0', result: '0x' });
          }
          return rpc(url, init);
        };
        window.attempts = [];
        window.completed = 0;
        chrome.runtime.sendMessage = (message, callback) => {
          let response;
          if (message.type === 'prepareFeePaymentQuote') window.feeRequest = message;
          if (message.type === 'cacheAvatarImage' && message.url === usdc.logoUrl) {
            response = { dataUrl: usdcRaster };
          } else if (message.type === 'getDelegationStatus' && '${wallet}' === 'seedPhrase' && '${mode}' === 'send') {
            response = {success:true, delegate:null};
          } else if (message.type.startsWith('executeSwap')) {
            window.attempts.push(message);
            response = window.fail ? { success: true, error: 'Broadcast unconfirmed' } : { success: true, txIds: ['fixture'] };
          } else if (sameNetwork && message.type === 'resolveTokenMetadata' && ['0x1111', '0x2222'].includes(message.tokenAddress.slice(0,6))) {
            response = { success: true, data: {symbol:message.tokenAddress.startsWith('0x1111') ? 'AERO' : 'USDT', decimals:6} };
          } else if (message.type === 'checkTokenAllowance') {
            response = { success: true, allowance: '0' };
          } else if (message.type === 'fetchBridgeQuote') {
            return transport(message).then(result => {
              const route = result.data.result.manualRoutes[0];
              route.quoteId = 'fixture-' + message.inputToken;
              route.quoteExpiry = Math.floor(Date.now()/1000) + 120;
              route.txData.value = message.inputAmount;
              if (window.noRoute) result.success = false;
              callback?.(result);
              return result;
            });
          } else if (message.type === 'fetchSwapPrice' || message.type === 'fetchSwapQuote') {
            return transport({...message, type:'fetchSwapPrice'}).then(result => {
              // The preview rate is quoted for 0.5 ETH. Scale both estimates and firm quotes to the chosen portion.
              for (const key of ['buyAmount', 'minBuyAmount']) {
                result.data[key] = String(BigInt(result.data[key]) * BigInt(message.sellAmount) / (window.highImpact ? 1000000000000000000n : 500000000000000000n));
              }
              if (sameNetwork) {
                result.data.buyAmount = result.data.minBuyAmount = message.sellAmount;
                result.data.issues.allowance = { spender: result.data.allowanceTarget };
                result.data.transaction = {to:previewBaseUsdc, data:'0x12345678', value:'0', gas:'150000'};
              } else if (message.type === 'fetchSwapQuote') {
                result.data.transaction = {to:previewBaseUsdc, data:'0x12345678', value:message.sellAmount, gas:'150000'};
              }
              callback?.(result);
              return result;
            });
          } else return transport(message, callback);
          callback?.(response);
          return Promise.resolve(response);
        };
        const done = () => window.completed++;
        const props = {accountId: account.accountId, accountType: '${wallet}', fromAddress: account.address,
          chainId:8453, chainName:'Base', token:usdc,
          initialBuyToken: {address:previewBaseUsdc, name:usdc.name, symbol:usdc.symbol, decimals:usdc.decimals, logoURI:usdc.logoUrl},
          onBack(){}, onTransferInitiated:done, onSwapInitiated:done, onChainChange(){}};
        ReactDOMClient.createRoot(document.getElementById('preview-root')).render(
          React.createElement(ThemeProvider, null, React.createElement(NetworksProvider, null,
            React.createElement(${mode === "send" ? "Transfer" : "Swap"},props))));
      `,
    }));
    await page.goto(base + "/preview/" + mode + "?wallet=privateKey&frame=popup&theme=" + theme + "&canvas=1");
    const multiple = button(mode === "send" ? "Send multiple" : "Swap multiple");
    await multiple.waitFor();
    if (mode === "send") await checkSendFooter(page);
    if (mode === "swap") await expect(button(/ETH/).first()).toBeVisible();
    const usdcLogo = page.locator('img[alt="USDC"], button:has-text("USDC") img[alt=""][src^="data:image/png;"]');
    await expect(usdcLogo).toBeVisible();
    await shot("single");
    if (wallet === "privateKey") {
      const symbol = mode === "swap" ? "ETH" : "USDC";
      await page.getByRole("button", { name: symbol, exact: true }).click();
      const search = page.getByRole("searchbox", { name: /Search tokens by name/i });
      await expect(search).toBeFocused();
      await expect(page.getByRole("button", { pressed: true, name: new RegExp(symbol) })).toHaveCount(1);
      await search.fill("usdc");
      await expect(page.locator('li button[aria-pressed]').filter({ hasText: "USDC" })).toHaveCount(1);
      await button(/Change network, currently Base/).last().click();
      const networkSearch = page.getByRole("searchbox", { name: "Search networks" });
      await expect(networkSearch).toHaveValue("");
      await networkSearch.press("Escape");
      await expect(search).toHaveValue("usdc");
      await expect(search).toBeFocused();
      await search.press("Escape");
      await expect(multiple).toBeVisible();
    }
    if (wallet === "privateKey") {
      const card = page.getByRole("group", { name: mode === "swap" ? "You pay" : "You send", exact: true });
      const slider = card.getByRole("slider", { name: "Percentage of balance to " + mode });
      const input = card.getByRole("textbox", { name: mode === "swap" ? "Amount to pay" : "Amount", exact: true });
      const field = await input.boundingBox();
      const thumb = await slider.boundingBox();
      const balance = await card.getByText("Balance", { exact: true }).boundingBox();
      expect(thumb.y).toBeGreaterThanOrEqual(field.y + field.height);
      expect(thumb.y + thumb.height).toBeLessThanOrEqual(balance.y);
      await input.fill("0.000001");
      await expect(card.getByText("<1%", { exact: true })).toBeVisible();
      await button("MAX").click();
      await expect(card.getByText("100%", { exact: true })).toBeVisible();
      await slider.press("Home");
      await expect(input).toHaveValue("");
      await slider.press("ArrowRight");
      await expect(slider).toHaveAttribute("aria-valuenow", "1");
      await slider.press("Home");
    }
    if (mode === "send") await page.locator("#send-recipient").fill(recipient);
    await multiple.click();
    const payEth = button(/ETH.*Base/s).first();
    const mainnetEth = button(/ETH.*Ethereum/s).first();
    const networkFilter = button(/Change network, currently/);
    await expect(networkFilter).toHaveAccessibleName("Change network, currently All networks");
    await expect(mainnetEth).toBeVisible();
    if (mode === "swap") {
      await expect(payEth).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByText("1 of 10 selected")).toBeVisible();
    } else {
      await payEth.click();
    }
    await expect(usdcLogo).toBeVisible();
    await button(/USDC.*Base/s).first().click();
    await networkFilter.click();
    await page.getByRole("searchbox").fill("Ethereum");
    await button(/Ethereum/).first().click();
    await expect(payEth).toHaveCount(0);
    await expect(mainnetEth).toHaveAttribute("aria-pressed", "false");
    await mainnetEth.click();
    await expect(page.getByText("3 of 10 selected")).toBeVisible();
    await networkFilter.click();
    await button(/All networks/).click();
    await expect(payEth).toHaveAttribute("aria-pressed", "true");
    await expect(mainnetEth).toHaveAttribute("aria-pressed", "true");
    await expect(button(/USDC.*Base/s).first()).toHaveAttribute("aria-pressed", "true");
    await shot("picker");
    await button(/Continue with 3/).click();
    if (mode === "send") await checkSendFooter(page);
    const amount = (symbol, chain) => page.getByLabel(symbol + " amount on " + chain);
    const slider = (symbol, chain) => page.getByRole("slider", { name: symbol + " balance on " + chain, exact: true });
    const baseEth = slider("ETH", "Base");
    await expect(baseEth).toHaveAttribute("aria-valuenow", "95");
    await expect(slider("USDC", "Base")).toHaveAttribute("aria-valuenow", "100");
    if (wallet === "privateKey") {
      const field = amount("ETH", "Base");
      const viewport = page.viewportSize();
      const initial = await field.boundingBox();
      await page.setViewportSize({ ...viewport, width: viewport.width + 120 });
      const wider = await field.boundingBox();
      expect(wider.width - initial.width).toBeGreaterThan(100);
      expect(wider.x).toBeCloseTo(initial.x, 0);
      await page.setViewportSize(viewport);
    }
    const track = await baseEth.locator("..").locator(".chakra-slider__track").boundingBox();
    const drag = async (percent) => {
      const thumb = await baseEth.boundingBox();
      await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
      await page.mouse.down();
      await page.mouse.move(track.x + track.width * percent / 95, track.y + track.height / 2, { steps: 8 });
      await page.mouse.up();
    };
    await drag(52);
    await expect(amount("ETH", "Base")).toHaveValue("1.40613");
    await expect(slider("ETH", "Ethereum")).toHaveAttribute("aria-valuenow", "95");
    await baseEth.press("ArrowRight");
    await expect(baseEth).toHaveAttribute("aria-valuenow", "51");
    await baseEth.press("Home");
    await expect(button("Review " + mode)).toBeDisabled();
    await baseEth.press("End");
    await expect(amount("ETH", "Base")).toHaveValue("2.671647");
    await amount("ETH", "Base").fill("0.5");
    await expect(baseEth).toHaveAttribute("aria-valuenow", "18");
    await drag(50);
    await expect(amount("ETH", "Base")).toHaveValue("1.40613");
    await amount("ETH", "Ethereum").fill("0.5");
    if (mode === "swap") {
      await expect(page.getByText("Already the receive token")).toBeVisible();
      await expect(button("Review swap")).toBeDisabled();
      await page.evaluate(() => { window.noRoute = true; });
      await button("Remove USDC on Base").click();
      await expect(page.getByText("No bridge route")).toBeVisible();
      await page.evaluate(() => { window.noRoute = false; });
      await button("Retry quotes").click();
    } else {
      await expect(page.locator("#send-recipient")).toHaveValue(recipient);
      await amount("USDC", "Base").fill("0.0000001");
      await expect(button("Review send")).toBeDisabled();
      await slider("USDC", "Base").press("End");
      await expect(amount("USDC", "Base")).toHaveValue("321.123");
      const usdcTrack = slider("USDC", "Base").locator("..").locator(".chakra-slider__track");
      const bounds = await usdcTrack.boundingBox();
      await page.mouse.click(bounds.x + bounds.width * 0.75, bounds.y + bounds.height / 2);
      await expect(amount("USDC", "Base")).toHaveValue("240.84225");
    }
    await expect(button("Review " + mode)).toBeEnabled({ timeout: 12000 });
    await expect(usdcLogo).toBeVisible();
    await shot("edit");
    await button("Review " + mode).click();
    const confirm = button("Confirm " + mode);
    await confirm.waitFor();
    await expect(page.getByText("Signing with", { exact: true })).toBeVisible();
    const reviewLogo = page.getByAltText("USDC", { exact: true }).first();
    await expect(reviewLogo).toBeVisible();
    await expect.poll(() => reviewLogo.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    if (mode === "send") await expect(button("Copy recipient address")).toBeVisible();
    else await expect(page.getByText("Minimum if all routes settle")).toBeVisible();
    if (mode === "send" && wallet === "privateKey") {
      await expect(confirm).toBeDisabled();
      for (const network of ["Base", "Ethereum"]) {
        await button("Check recipient on " + network).click();
        await expect(page.getByRole("checkbox", {name: new RegExp("on " + network + "\\.")})).toBeFocused();
        await page.getByText("I verified this contract can receive these tokens on " + network + ".").click();
      }
    }
    await expect(confirm).toBeEnabled({ timeout: 12000 });
    if (wallet === "bankr") {
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      await expect(amount("ETH", "Base")).toHaveValue("1.40613");
      await expect(amount("ETH", "Ethereum")).toHaveValue("0.5");
      if (mode === "send") {
        await expect(amount("USDC", "Base")).toHaveValue("240.84225");
        await expect(page.locator("#send-recipient")).toHaveValue(recipient);
      }
      await button("Review " + mode).click();
      await expect(confirm).toBeEnabled({ timeout: 12000 });
    }
    const gas = button(/Estimated gas/);
    await expect(gas).toContainText("$");
    await shot("review");
    await gas.click();
    await expect(page.locator("summary").first()).toBeInViewport();
    const firstNetwork = page.locator("summary").first();
    await firstNetwork.click();
    await expect(firstNetwork).toHaveAttribute("aria-expanded", "true");
    await firstNetwork.press("Enter");
    await expect(firstNetwork).toHaveAttribute("aria-expanded", "false");
    await page.evaluate((stop) => { window.fail = stop; }, wallet === "trezor");
    await confirm.click();
    if (wallet === "trezor") await button("View Activity").waitFor();
    else await page.waitForFunction(() => window.completed === 1);
    const messages = await page.evaluate(() => window.attempts);
    const first = messages[0];
    assert.equal(messages.length, wallet === "trezor" ? 1 : 2);
    assert.equal(first.type, mode === "swap" || ["ledger", "trezor", "seedPhrase"].includes(wallet)
      ? "executeSwapDirect" : wallet === "bankr" ? "executeSwapBatch" : "executeSwapAtomicPK");
    if (first.type === "executeSwapAtomicPK") {
      assert.ok(first.reviewedDelegation.delegate);
      assert.equal(typeof first.reviewedDelegation.needsAuth, "boolean");
    }
    const calls = first.transactions ?? first.originalTransactions;
    assert.equal(BigInt(calls[0].tx.value), 1406130000000000000n);
    assert.ok(calls.every((entry) => entry.tx.chainId === 8453 && first.fromAddress === entry.tx.from));
    if (mode === "send") {
      assert.equal(calls[0].tx.to.toLowerCase(), recipient);
      assert.ok(calls[1].tx.data.toLowerCase().includes(recipient.slice(2)));
      assert.equal(BigInt("0x" + calls[1].tx.data.slice(-64)), 240842250n);
    }
    if (messages.length > 1) {
      assert.equal(messages[1].transactions[0].tx.chainId, 1);
      if (mode === "swap") assert.equal(messages[1].transactions[0].bridge.destinationChainId, 8453);
    }
    if (wallet === "privateKey" && mode === "swap") {
      await page.reload();
      await page.evaluate(() => { window.highImpact = true; });
      await multiple.click();
      await mainnetEth.click();
      await button(/Continue with 2/).click();
      await amount("ETH", "Base").fill("0.5");
      await amount("ETH", "Ethereum").fill("0.5");
      const warning = page.getByText(/High price impact/i).first();
      await expect(warning).toBeVisible();
      for (let i = 0; i < 2; i++) {
        await page.getByRole("group", { name: "You receive" }).getByRole("button", { name: "USDC", exact: true }).click();
        await page.getByText("USDC", { exact: true }).first().click();
        await expect(warning).toBeVisible();
        await expect(button("Review swap")).toBeDisabled();
      }
      await warning.click();
      await page.getByText("I understand the price impact and want to continue.").click();
      await page.keyboard.press("Escape");
      await button("Review swap").click();
      await expect(confirm).toBeVisible();
      await expect(warning).toBeVisible();
      await expect(confirm).toBeDisabled();
      await shot("impact");
    }
    if (wallet === "privateKey") {
      await page.reload();
      if (mode === "send") await page.locator("#send-recipient").fill(recipient);
      await multiple.click();
      if (mode === "send") await payEth.click();
      await expect(networkFilter).toHaveAccessibleName("Change network, currently All networks");
      await mainnetEth.click();
      await button("Continue with 2 tokens").click();
      const exact = "0.501234567890123456";
      await amount("ETH", "Ethereum").fill(exact);
      const percent = await slider("ETH", "Ethereum").getAttribute("aria-valuenow");
      await button("Remove ETH on Base").click();
      await expect(multiple).toBeVisible();
      if (mode === "send") await checkSendFooter(page);
      await expect(page.getByText("Ethereum", { exact: true }).first()).toBeVisible();
      await expect(page.locator('input[inputmode="decimal"]').first()).toHaveValue(exact);
      await expect(page.getByRole("slider", { name: "Percentage of balance to " + mode }))
        .toHaveAttribute("aria-valuenow", percent);
      if (mode === "send") await expect(page.locator("#send-recipient")).toHaveValue(recipient);
      else await expect(button("Review bridge")).toBeEnabled();
      await shot("remaining");

      await page.evaluate(() => sessionStorage.setItem("sameNetwork", "1"));
      await page.reload();
      if (mode === "send") await page.locator("#send-recipient").fill(recipient);
      await multiple.click();
      await payEth.click();
      if (mode === "swap") {
        await button(/AERO.*Base/s).first().click();
        await button(/USDT.*Base/s).first().click();
      } else await button(/USDC.*Base/s).first().click();
      await button("Continue with 2 tokens").click();
      if (mode === "send") await amount("USDC", "Base").fill("250");
      await button("Review " + mode).click();
      const details = button("Transactions (batched)");
      await expect(details).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByText(/Approve .* for swap/)).toHaveCount(0);
      await expect(button(/Estimated gas/)).toHaveCount(0);
      await expect(page.getByText("Gas fee", { exact: true })).toHaveCount(1);
      if (mode === "send") {
        await expect(confirm).toBeDisabled();
        await button("Check recipient on Base").click();
        await page.getByText("I verified this contract can receive these tokens on Base.").click();
      }
      await expect(confirm).toBeEnabled();
      await shot("one-network");
      await details.click();
      await expect(details).toHaveAttribute("aria-expanded", "true");
      if (mode === "swap") {
        const calls = page.locator(".call-card-trigger");
        await expect(calls).toHaveCount(4);
        await expect(calls.nth(0)).toContainText(/Approve.*AERO/);
        await expect(calls.nth(2)).toContainText(/Approve.*USDT/);
        await expect(calls.nth(1).locator("..")).toContainText(/AERO.*USDC/);
        await expect(calls.nth(3).locator("..")).toContainText(/USDT.*USDC/);
      }
      await details.click();
      const feePicker = page.getByText("Pay network fee with", { exact: true }).locator("..").getByRole("button");
      await feePicker.click();
      await button(/USDC.*Balance/s).click();
      await expect(page.getByText("Maximum fee", { exact: true })).toBeVisible();
      await expect(confirm).toBeEnabled();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      await shot("token-fee");
      await feePicker.click();
      await page.getByRole("dialog").getByRole("button", { name: /ETH/ }).click();
      await expect(page.getByText("Gas fee", { exact: true })).toBeVisible();
      await expect(confirm).toBeEnabled();
      await feePicker.click();
      await button(/USDC.*Balance/s).click();
      await expect(page.getByText("Maximum fee", { exact: true })).toBeVisible();
      await confirm.click();
      await page.waitForFunction(() => window.completed === 1);
      const { attempts, feeRequest } = await page.evaluate(() => ({ attempts: window.attempts, feeRequest: window.feeRequest }));
      assert.equal(attempts.length, 1);
      const [paid] = attempts;
      assert.equal(paid.type, "executeSwapWithFeeToken");
      assert.equal(paid.requestId, feeRequest.requestId);
      assert.equal(paid.quoteId, "preview-base-usdc-fee-quote");
      assert.equal(paid.originalTransactions.length, mode === "swap" ? 4 : 2);
      assert.deepEqual(paid.originalTransactions.map(({tx: {to, data, value}}) => ({to, data, value})),
        feeRequest.requestPayload.calls);
    }
    console.log("PASS", wallet, mode, width, theme);
  } catch (error) {
    console.log(await page.locator("body").innerText(), errors);
    await shot("failure");
    throw error;
  } finally {
    await page.close();
  }
}

try {
  for (const wallet of ["privateKey", "seedPhrase", "ledger", "trezor", "bankr"]) {
    await run(wallet, "send", wallet === "privateKey" ? 320 : 380, wallet === "seedPhrase" ? "bauhaus" : "midnight");
    await run(wallet, "swap", 360, "midnight");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
