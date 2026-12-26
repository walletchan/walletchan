// Preview-only browser entry. Vite resolves these imports against apps/extension.
import { encodeAbiParameters, numberToHex, parseUnits } from "viem";
import { installPreviewChrome } from "/src/preview/previewChrome";
import { previewPortfolioResponse } from "/src/preview/portfolioScenarioFixtures";
import { USDC_LOGO_URL, WALLETCHAN_ICON_URL } from "/src/constants/externalUrls";
import { previewAssets } from "/src/preview/previewAssets";

async function raster(url) {
  const icon = new Image();
  icon.src = url;
  await icon.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(icon.naturalWidth, 96);
  canvas.height = Math.min(icon.naturalHeight, 96);
  canvas.getContext("2d").drawImage(icon, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL();
}

async function start() {
  // Use the real picker artwork through the same cache boundary as portfolio tokens.
  const usdc = previewPortfolioResponse.tokens.find(token => token.symbol === "USDC");
  installPreviewChrome();
  if (chrome.runtime.id !== "walletchan-preview") throw Error("Expected mock runtime");
  // Give the editor a second funded chain without changing the default preview.
  if (new URLSearchParams(location.search).get("flow") === "multiple") {
    if (location.pathname.endsWith("/send")) {
      Object.assign(usdc, { balance: "5321.123", balanceFormatted: "5321.123", valueUsd: 5321.123 });
      previewPortfolioResponse.totalValueUsd += 5000;
    }
    const eth = previewPortfolioResponse.tokens.find(token => token.symbol === "ETH" && token.chainId === 8453);
    previewPortfolioResponse.tokens.push({ ...eth, chainId: 1 });
    previewPortfolioResponse.totalValueUsd += eth.valueUsd;
    // Model a regular recipient. The default preview reports deployed code.
    const previewFetch = window.fetch;
    window.fetch = async (url, init) => {
      if (typeof init?.body === "string" && init.body.includes("eth_getCode")) {
        const rpc = JSON.parse(init.body);
        if (rpc.method === "eth_getCode") return Response.json({ jsonrpc: "2.0", id: rpc.id, result: "0x" });
      }
      if (location.pathname.endsWith("/send") && typeof init?.body === "string" && init.body.includes("eth_call")) {
        const rpc = JSON.parse(init.body);
        const balance = numberToHex(parseUnits(usdc.balance, usdc.decimals), { size: 32 });
        if (rpc.method === "eth_call" && rpc.params[0].to?.toLowerCase() === usdc.contractAddress.toLowerCase()
          && rpc.params[0].data?.startsWith("0x70a08231")) {
          return Response.json({ jsonrpc: "2.0", id: rpc.id, result: balance });
        }
        if (document.querySelector('[id^="payee-"]') && rpc.method === "eth_call" && rpc.params[0].data?.startsWith("0x82ad56cb")) {
          const result = encodeAbiParameters([{ type: "tuple[]", components: [{ type: "bool" }, { type: "bytes" }] }],
            [[[true, balance]]]);
          return Response.json({ jsonrpc: "2.0", id: rpc.id, result });
        }
      }
      return previewFetch(url, init);
    };
  }
  usdc.logoUrl = new URL(usdc.logoUrl, "https://example.com").href;
  const icons = new Map([
    [usdc.logoUrl, await raster(previewAssets.tokens.usdc)],
    [WALLETCHAN_ICON_URL, await raster(previewAssets.brand.walletChan)],
  ]);
  icons.set(USDC_LOGO_URL, icons.get(usdc.logoUrl));
  const send = chrome.runtime.sendMessage;
  chrome.runtime.sendMessage = (message, callback) => {
    if (message.type === "cacheAvatarImage" && icons.has(message.url)) {
      const response = { dataUrl: icons.get(message.url) };
      callback?.(response);
      return Promise.resolve(response);
    }
    // The preview models the indicative ETH/USDC price. Supply a synthetic firm
    // quote to reach the real confirmation component. Never submit the request.
    if (message.type === "fetchSwapQuote") {
      return send({ ...message, type: "fetchSwapPrice" }).then(result => {
        result.data.transaction = {
          to: usdc.contractAddress, data: "0x12345678", value: message.sellAmount, gas: "150000",
        };
        callback?.(result);
        return result;
      });
    }
    return send(message, callback);
  };
  if (location.pathname === "/preview/rescue") await import("/scripts/rescue-fixture.jsx");
  else await import("/src/preview/index.tsx");
}

void start();
