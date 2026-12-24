import assert from "node:assert/strict";
import test from "node:test";
import { readNetworkPins, sortNetworkSelectorOptions, toggleNetworkPin } from "../../src/components/shared/NetworkSelector/model";

test("shared network selector orders funded chains by value before the unfunded group", () => {
  const sorted = sortNetworkSelectorOptions([
    { chainId: 1, name: "Ethereum", balanceUsd: 0 },
    { chainId: 42161, name: "Arbitrum", balanceUsd: 12 },
    { chainId: 8453, name: "Base", balanceUsd: 32 },
    { chainId: 137, name: "Polygon", balanceUsd: 4 },
  ]);

  assert.deepEqual(
    sorted.map((network) => network.name),
    ["Base", "Arbitrum", "Polygon", "Ethereum"],
  );
});

test("shared network selector keeps unknown-price funded chains ahead of Ethereum", () => {
  const sorted = sortNetworkSelectorOptions([
    { chainId: 10, name: "Optimism" },
    { chainId: 1, name: "Ethereum" },
    { chainId: 8453, name: "Base", isFunded: true },
    { chainId: 42161, name: "Arbitrum" },
  ]);

  assert.deepEqual(
    sorted.map((network) => network.name),
    ["Base", "Ethereum", "Arbitrum", "Optimism"],
  );
});

test("shared network selector keeps selectable Safe deployments above unsupported chains", () => {
  const sorted = sortNetworkSelectorOptions([
    {
      chainId: 137,
      name: "Polygon",
      balanceUsd: 25,
      isSelectable: false,
    },
    { chainId: 8453, name: "Base", isSelectable: true },
    { chainId: 1, name: "Ethereum", isSelectable: true },
  ]);

  assert.deepEqual(
    sorted.map((network) => network.name),
    ["Ethereum", "Base", "Polygon"],
  );
});

test("network pins append in click order across different Send and Swap lists", () => {
  const options = [
    { chainId: 1, name: "Ethereum", balanceUsd: 500 },
    { chainId: 10, name: "Optimism" },
    { chainId: 8453, name: "Base", balanceUsd: 20 },
    { chainId: 137, name: "Polygon", isSelectable: false },
  ];
  const first = toggleNetworkPin([137], 10);
  const both = toggleNetworkPin(first, 8453);
  const order = (ids: number[], choices = options) =>
    sortNetworkSelectorOptions(choices, ids).map(network => network.chainId);
  assert.deepEqual(order(both), [10, 8453, 1, 137]);
  assert.deepEqual(order(both, options.filter(network => network.chainId !== 10)), [8453, 1, 137]);
  const removed = toggleNetworkPin(both, 10);
  assert.deepEqual(order(removed), [8453, 1, 10, 137]);
  assert.deepEqual(order(toggleNetworkPin(removed, 10)), [8453, 10, 1, 137]);
  assert.deepEqual(order([]), [1, 8453, 10, 137]);
});

test("network pin preferences ignore malformed IDs and keep the first occurrence", () => {
  assert.deepEqual(readNetworkPins(undefined), []);
  assert.deepEqual(readNetworkPins("1"), []);
  assert.deepEqual(readNetworkPins([10, 1, 10, "2", -1, null, 0, 1.2, Infinity]), [10, 1]);
});
