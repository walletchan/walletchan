import assert from "node:assert/strict";
import test from "node:test";
import { groupHistoryMetadata, selectSwapHistoryEntry } from "../../src/chrome/transactions/swaps/historyMetadata";
import type { SwapTxEntry } from "../../src/chrome/transactions/swaps/types";

const address = "0x1111111111111111111111111111111111111111";

function entry(origin: string): SwapTxEntry {
  return {
    origin,
    favicon: null,
    functionName: origin,
    tx: { from: address, to: address, data: "0x", value: "0x0", chainId: 8453 },
  };
}

test("approval batches use the final reviewed action as their history title", () => {
  const approval = entry("Approve WCHAN for staking");
  const stake = entry("Stake WCHAN");

  assert.equal(selectSwapHistoryEntry([approval, stake]), stake);
});

test("specialized swap and bridge metadata retain priority", () => {
  const approval = entry("Approve token");
  const swap = { ...entry("Swap token"), swapMeta: {} as SwapTxEntry["swapMeta"] };
  const bridge = { ...entry("Bridge token"), bridge: {} as SwapTxEntry["bridge"] };

  assert.equal(selectSwapHistoryEntry([approval, swap]), swap);
  assert.equal(selectSwapHistoryEntry([approval, swap, bridge]), bridge);
});

test("grouped sends keep all symbols in send order and only the first three logos", () => {
  const eth = entry("Send ETH");
  const token = { ...entry("Send USDC"), tx: { ...eth.tx, data: "0xa9059cbb" }, favicon: "/usdc.png" };
  const third = { ...token, origin: "Send ABC", favicon: null };
  const grouped = groupHistoryMetadata([token, eth, third, { ...token, origin: "Send XYZ" }]);
  assert.equal(grouped.origin, "Send 4 tokens");
  assert.deepEqual(grouped.sendTokens, [
    { symbol: "USDC", logoUrl: "/usdc.png", native: false },
    { symbol: "ETH", logoUrl: undefined, native: true },
    { symbol: "ABC", logoUrl: undefined, native: false },
    { symbol: "XYZ", logoUrl: undefined, native: false },
  ]);
  assert.equal(groupHistoryMetadata([token]).sendTokens, undefined);
  assert.equal(groupHistoryMetadata([token, entry("Approve")]).sendTokens, undefined);
});
