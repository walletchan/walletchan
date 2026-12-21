import assert from "node:assert/strict";
import test from "node:test";
import { BungeeStatusCode as Code } from "@walletchan/shared/bungee";
import { groupHistoryMetadata } from "../../src/chrome/transactions/swaps/historyMetadata";
import { refreshRoutes } from "../../src/chrome/bridge/groupedRoutes";
import type { SwapTxEntry } from "../../src/chrome/transactions/swaps/types";

const entry = (symbol: string): SwapTxEntry => ({
  tx: { from: "0xabc", to: "0xdef", chainId: 1, data: "0x", value: "0" },
  origin: "Bridge " + symbol, favicon: null,
  bridge: { sourceChainId: 1, destinationChainId: 8453, destinationChainName: "Base",
    requestHash: "quote-" + symbol, routeName: "Route " + symbol },
  swapMeta: { sellTokenSymbol: symbol, sellTokenLogo: null, buyTokenSymbol: "USDC", buyTokenLogo: null },
});

test("approval plus bridge stays a single route, grouped bridge keeps every order", () => {
  const a = entry("AAA");
  const b = entry("BBB");
  const approve = { tx: a.tx, origin: "Approve", favicon: null };
  assert.deepEqual(groupHistoryMetadata([approve, a]).bridge, a.bridge);
  const grouped = groupHistoryMetadata([approve, a, approve, b]);
  const swap = groupHistoryMetadata([approve, { ...a, bridge: undefined }, approve, { ...b, bridge: undefined }]);
  assert.deepEqual(swap.swapMeta.sellTokenSymbols, ["AAA", "BBB"]);
  assert.equal(grouped.swapMeta.sellTokenSymbols, undefined);
  assert.equal(grouped.origin, "Bridge 2 tokens → Base");
  assert.equal(grouped.swapMeta.sellTokenSymbol, "2 tokens");
  assert.equal(grouped.bridge?.requestHash, undefined);
  assert.deepEqual(grouped.bridge?.routes?.map((route) => route.requestHash), ["quote-AAA", "quote-BBB"]);
  assert.equal(groupHistoryMetadata([{ ...approve, origin: "Send AAA" }, { ...approve, origin: "Send BBB" }]).origin, "Send 2 tokens");
});

test("a single successful delivery cannot settle the group, and a refund survives restart", async () => {
  const routes = groupHistoryMetadata([entry("AAA"), entry("BBB")]).bridge!.routes!;
  const first = await refreshRoutes(routes, "0xsource", async ({ requestHash }) => {
    if (requestHash === "quote-BBB") throw Error("provider timeout");
    return { success: true, result: [{ bungeeStatusCode: Code.FULFILLED, destinationData: { txHash: "0xdelivered" } }] };
  });
  assert.equal(first.terminal, false);
  assert.equal(first.delivered, 1);
  const read: string[] = [];
  const next = await refreshRoutes(JSON.parse(JSON.stringify(first.updated)), "0xsource", async ({ requestHash }) => {
    read.push(requestHash!);
    return { success: true, result: [{ bungeeStatusCode: Code.REFUNDED, refund: { txHash: "0xrefund" } }] };
  });
  assert.deepEqual(read, ["quote-BBB"]);
  assert.equal(next.terminal, true);
  assert.equal(next.delivered, 1);
  assert.equal(next.updated[0].destinationTxHash, "0xdelivered");
  assert.equal(next.updated[1].refundTxHash, "0xrefund");
});

test("mismatched Socket replies cannot complete a group", async () => {
  const routes = groupHistoryMetadata([entry("AAA"), entry("BBB")]).bridge!.routes!;
  const mismatch = await refreshRoutes(routes, "0xsource", async () =>
    ({ success: true, result: [{ quoteId: "other", bungeeStatusCode: Code.SETTLED }] }));
  assert.equal(mismatch.delivered, 0);
  const complete = await refreshRoutes(routes, "0xsource", async ({ requestHash }) =>
    ({ success: true, result: [{ quoteId: requestHash, bungeeStatusCode: Code.SETTLED }] }));
  assert.equal(complete.code, Code.FULFILLED);
  assert.equal(complete.delivered, 2);
});
