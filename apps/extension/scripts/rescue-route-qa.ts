/** Synthetic recipient quotes routed through the installed service worker. */
import { expect, type Page, type Worker } from "@playwright/test";
import {
  BUILT_IN_CHAIN_URLS,
  WALLETCHAN_SWAP_API_BASE,
  WALLETCHAN_BRIDGE_API_BASE,
} from "../src/constants/externalUrls";

export async function quotedTarget(page: Page, worker: Worker, from: string, recipient: string, bridge: boolean, contractRecipient = false) {
  const sellToken = "0x" + "4".repeat(40);
  const buyToken = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
  const tx = { from, chainId: 1, to: "0x" + "5".repeat(40), data: "0xdeadbeef" + recipient.slice(2), value: "0" };
  const minimum = "1000000000000000000";
  const output = { token: { address: buyToken, chainId: 8453 }, minAmountOut: minimum, amount: minimum };
  const result = bridge
    ? { result: { manualRoutes: [{ quoteId: "qa-route", txData: tx, output }] } }
    : { transaction: tx, sellToken, buyToken, sellAmount: "5", minBuyAmount: minimum, buyAmount: minimum };
  await worker.evaluate(
    ({ endpoint, base, recipient, result, bridge, bridgeCode }) => {
      const fixture = Object.assign(globalThis, { bridgeCode });
      const rpc = globalThis.fetch;
      // A wrong-chain response must fail closed before a fresh review can pass.
      let wrongChain = true;
      globalThis.fetch = async (url, init) => {
        if (String(url).startsWith(endpoint + "/quote?")) {
          if (new URL(String(url)).searchParams.get(bridge ? "receiverAddress" : "recipient") !== recipient)
            throw Error("Incorrect recipient");
          return Response.json(result);
        }
        if (bridge && new URL(String(url)).href === new URL(base).href) {
          const { id, method } = JSON.parse(String(init?.body));
          if (method === "eth_chainId" && wrongChain) {
            wrongChain = false;
            return Response.json({ id, jsonrpc: "2.0", result: "0x1" });
          }
          if (method === "eth_chainId" || method === "eth_getCode")
            return Response.json({ id, jsonrpc: "2.0", result: method === "eth_chainId" ? "0x2105" : fixture.bridgeCode });
        }
        return rpc(url, init);
      };
    },
    {
      endpoint: bridge ? WALLETCHAN_BRIDGE_API_BASE : WALLETCHAN_SWAP_API_BASE,
      base: BUILT_IN_CHAIN_URLS[8453].rpc,
      bridgeCode: contractRecipient ? "0x60006000f3" : "0xef0100" + "7".repeat(40),
      recipient,
      result,
      bridge,
    },
  );
  const message = bridge
    ? {
        type: "fetchBridgeQuote",
        userAddress: from,
        receiverAddress: recipient,
        originChainId: 1,
        destinationChainId: 8453,
        inputToken: sellToken,
        outputToken: buyToken,
        inputAmount: "5",
      }
    : { type: "fetchSwapQuote", chainId: 1, taker: from, recipient, sellToken, buyToken, sellAmount: "5" };
  const quote = await page.evaluate((message) => chrome.runtime.sendMessage({ ...message, rescue: true }), message);
  expect(quote.success, quote.error).toBe(true);
  const { rescueOutput, reviewExpiresAt } = quote.data;
  expect(rescueOutput.recipient).toBe(recipient);
  expect(rescueOutput.minimum).toBe(minimum);
  const entry = {
    tx,
    origin: bridge ? "Bridge" : "Swap",
    favicon: null,
    rescueOutput,
    reviewExpiresAt,
    swapMeta: { sellTokenSymbol: "TEST", buyTokenSymbol: "ETH", sellTokenLogo: null, buyTokenLogo: null },
    ...(bridge && {
      bridge: {
        requestHash: "qa-route",
        sourceChainId: 1,
        destinationChainId: 8453,
        receiverAddress: recipient,
        destinationChainName: "Base",
      },
    }),
  };
  return { kind: "swap", entries: [entry] };
}
