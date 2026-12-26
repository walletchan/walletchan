import { groupHistoryMetadata } from "../../src/chrome/transactions/swaps/historyMetadata";
import { parseRecipientList } from "../../src/components/Transfer/model/recipientImport";
import test from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, erc20Abi, getAddress, parseAbi, zeroAddress, type Hex } from "viem";
import { deployments, paymentCalls, splitEvenly, verifiedRuntime } from "../../src/components/Transfer/model/distribution";

const token = { chainId: 8453, symbol: "USDC", decimals: 6, balance: "10", name: "USD Coin",
  contractAddress: "0x" + "ab".repeat(20), priceUsd: 1, valueUsd: 10, balanceFormatted: "10" };
const from = "0x" + "11".repeat(20);
const rows = ["22", "33"].map((b, i) => ({ address: "0x" + b.repeat(20), amount: String(i + 1) }));
const native = { ...token, contractAddress: "native", decimals: 18, symbol: "ETH" };
const abi = parseAbi(["function disperseEther(address[],uint256[]) payable", "function disperseToken(address,address[],uint256[])"]);
const addresses = rows.map(p => p.address);

test("equal splits preserve indivisible units and never round a recipient up past the total", () => {
  assert.deepEqual(splitEvenly(10000000n, 3, 6), ["3.333334", "3.333333", "3.333333"]);
  assert.deepEqual(splitEvenly(9007199254740993n, 2, 0), ["4503599627370497", "4503599627370496"]);
  assert.deepEqual(splitEvenly(1n, 2, 0), ["1", "0"]);
});

test("batch calls pay recipients directly without allowances", () => {
  const calls = paymentCalls(token, from, rows, "3");
  assert.equal(calls.length, 2);
  const history = groupHistoryMetadata(calls);
  assert.equal(history.origin, "Distribute USDC to 2 recipients");
  assert.equal(history.sendTokens, undefined);
  calls.forEach(({ tx }, i) => {
    assert.equal(tx.to, token.contractAddress);
    assert.deepEqual(decodeFunctionData({ abi: erc20Abi, data: tx.data as Hex }).args,
      [addresses[i], BigInt(i + 1) * 1000000n]);
  });
  assert.deepEqual(paymentCalls(native, from, rows, "3").map(c => c.tx.to), addresses);
});

test("Disperse receives exact native value or an exact allowance followed by distribution", () => {
  for (const target of deployments) {
    assert.equal(getAddress(target), target);
    const ether = paymentCalls(native, from, rows, "3", target);
    assert.equal(ether.length, 1);
    assert.equal(ether[0].tx.to, target);
    assert.equal(BigInt(ether[0].tx.value), 3n * 10n ** 18n);
    assert.deepEqual(decodeFunctionData({ abi, data: ether[0].tx.data as Hex }).args,
      [addresses, [10n ** 18n, 2n * 10n ** 18n]]);
    const calls = paymentCalls(token, from, rows, "3", target);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].tx.to, getAddress(token.contractAddress));
    assert.deepEqual(decodeFunctionData({ abi: erc20Abi, data: calls[0].tx.data as Hex }),
      { functionName: "approve", args: [target, 3000000n] });
    assert.equal(calls[1].tx.to, target);
    assert.deepEqual(decodeFunctionData({ abi, data: calls[1].tx.data as Hex }),
      { functionName: "disperseToken", args: [getAddress(token.contractAddress), addresses, [1000000n, 2000000n]] });
  }
});

test("invalid payments and unknown runtimes cannot authorize a distribution", () => {
  for (const second of [rows[0], { address: zeroAddress, amount: "2" }, { ...rows[1], amount: "2.0000001" },
    { ...rows[1], amount: "1" }, { ...rows[1], amount: "0" }]) {
    assert.throws(() => paymentCalls(token, from, [rows[0], second], "3", deployments[0]));
  }
  assert.throws(() => paymentCalls({ ...token, balance: "2" }, from, rows, "3"));
  assert.equal(verifiedRuntime(), false);
  assert.equal(verifiedRuntime("0x"), false);
  assert.equal(verifiedRuntime(("0x" + "01".repeat(1780)) as Hex), false);
});

test("recipient import preserves mixed separators, order and exact token units", () => {
  const input = "0x314ab97b76e39d63c78d5c86c2daf8eaa306b182 3.141592\r\napoorv.eth,2.7182\n\n0x141ca95b6177615fb1417cf70e930e102bf8f584=1.41421";
  const { entries, total } = parseRecipientList(input, 6, name => name.endsWith(".eth"));
  assert.equal(total, 7274002n);
  assert.deepEqual(entries.map(row => row.amount), ["3.141592", "2.7182", "1.41421"]);
  assert.equal(entries[1].recipient, "apoorv.eth");
  assert.equal(parseRecipientList(from + " , 9007199254740993.000001", 6, () => false).total, 9007199254740993000001n);
});

test("a bad line rejects the whole import and identifies the source line", () => {
  for (const line of [from + " 2", "broken", "bad 3", zeroAddress + " 1", ...["0", "1.0000001", "-1", "1e2", "1,000"].map(value => addresses[0] + " " + value)]) {
    assert.throws(() => parseRecipientList(from + " 1\n\n" + line, 6, () => false), /Line 3/);
  }
});
