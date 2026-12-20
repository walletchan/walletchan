/** Run with dev:preview. Production forms, synthetic balances, quotes and submission transport. */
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
          if (message.type === 'cacheAvatarImage' && message.url === usdc.logoUrl) {
            response = { dataUrl: usdcRaster };
          } else if (message.type === 'getDelegationStatus' && '${wallet}' === 'seedPhrase' && '${mode}' === 'send') {
            response = {success:true, delegate:null};
          } else if (message.type.startsWith('executeSwap')) {
            window.attempts.push(message);
            response = window.fail ? { success: true, error: 'Broadcast unconfirmed' } : { success: true, txIds: ['fixture'] };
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
                result.data[key] = String(BigInt(result.data[key]) * BigInt(message.sellAmount) / 500000000000000000n);
              }
              if (message.type === 'fetchSwapQuote') {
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
    await button("Add tokens").waitFor();
    const usdcLogo = page.locator('img[alt="USDC"], button:has-text("USDC") img[alt=""][src^="data:image/png;"]');
    await expect(usdcLogo).toBeVisible();
    await shot("single");
    if (mode === "send") await page.locator("#send-recipient").fill(recipient);
    await button("Add tokens").click();
    await button(/ETH.*Base/s).first().click();
    await expect(usdcLogo).toBeVisible();
    await button(/USDC.*Base/s).first().click();
    await page.getByRole("searchbox").fill("Ethereum");
    await button(/ETH.*Ethereum/s).first().click();
    await shot("picker");
    await button(/Continue with 3/).click();
    const amount = (symbol, chain) => page.getByLabel(symbol + " amount on " + chain);
    const slider = (symbol, chain) => page.getByRole("slider", { name: symbol + " balance on " + chain, exact: true });
    const baseEth = slider("ETH", "Base");
    await expect(baseEth).toHaveAttribute("aria-valuenow", "95");
    await expect(slider("USDC", "Base")).toHaveAttribute("aria-valuenow", "100");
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
    if (mode === "send" && wallet === "privateKey") {
      await expect(confirm).toBeDisabled();
      for (const network of ["Base", "Ethereum"]) {
        await page.getByText("I verified this contract can receive these tokens on " + network + ".").click();
      }
    }
    await expect(confirm).toBeEnabled({ timeout: 12000 });
    await shot("review");
    await page.evaluate((stop) => { window.fail = stop; }, wallet === "trezor");
    await confirm.click();
    if (wallet === "trezor") await button("View Activity").waitFor();
    else await page.waitForFunction(() => window.completed === 1);
    const messages = await page.evaluate(() => window.attempts);
    const first = messages[0];
    assert.equal(messages.length, wallet === "trezor" ? 1 : 2);
    assert.equal(first.type, mode === "swap" || ["ledger", "trezor", "seedPhrase"].includes(wallet)
      ? "executeSwapDirect" : wallet === "bankr" ? "executeSwapBatch" : "executeSwapAtomicPK");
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
