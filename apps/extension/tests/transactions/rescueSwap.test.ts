import test from "node:test";
import assert from "node:assert/strict";
import { encodeFunctionData, erc20Abi, zeroAddress } from "viem";
import { BUNGEE_NATIVE_TOKEN, type BungeeQuoteResponse } from "@walletchan/shared/bungee";
import { pinRescueQuote, checkPinnedRoutes } from "../../src/chrome/transactions/swaps/rescueQuotes";
import { validateRescueSwap, rescueSwapReceipts } from "../../src/chrome/transactions/swaps/rescue";
import type { SwapTxEntry } from "../../src/chrome/transactions/swaps/types";
import type { SwapQuoteResponse } from "../../src/chrome/swap/types";
import type { Account } from "../../src/chrome/types";

const from = "0x1111111111111111111111111111111111111111";
const recipient = "0x2222222222222222222222222222222222222222";
const sell = "0x3333333333333333333333333333333333333333";
const buy = "0x4444444444444444444444444444444444444444";
const spender = "0x5555555555555555555555555555555555555555";
const source: Account = {
  id: "s",
  type: "seedPhrase",
  compromised: true,
  seedGroupId: "id",
  derivationIndex: 0,
  address: from,
  createdAt: 1,
};
const request = {
  type: "fetchSwapQuote",
  chainId: 1,
  taker: from,
  recipient,
  sellToken: sell,
  buyToken: buy,
  sellAmount: "5",
} as const;
const tx = { chainId: 1, from, to: spender, data: "0xdeadbeef" + recipient.slice(2), value: "0" };
const quote = {
  transaction: tx,
  sellToken: sell,
  buyToken: buy,
  sellAmount: "5",
  minBuyAmount: "47",
  buyAmount: "50",
  issues: { allowance: { spender } },
} as unknown as SwapQuoteResponse;
const swapMeta = { sellTokenSymbol: "A", buyTokenSymbol: "B", sellTokenLogo: null, buyTokenLogo: null };
const swap = (): SwapTxEntry => {
  const { rescueOutput, reviewExpiresAt } = pinRescueQuote(request, quote);
  return { tx, origin: "Swap", swapMeta, favicon: null, rescueOutput, reviewExpiresAt };
};
const approve = (amount: bigint): SwapTxEntry => ({
  tx: {
    ...tx,
    to: sell,
    data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, amount] }),
  },
  origin: "Approve",
  functionName: "approve",
  favicon: null,
  reviewExpiresAt: Date.now() + 80_000,
});
const send = (address = recipient): SwapTxEntry => ({
  tx: { ...tx, to: address, data: "0x", value: "0x2" },
  origin: "Send ETH",
  favicon: null,
  rescueOutput: { chainId: 1, recipient: address, token: BUNGEE_NATIVE_TOKEN, minimum: "2" },
});

test("firm swap binds approval, calls, recipient, minimum and expiry to worker response", () => {
  const entry = swap();
  checkPinnedRoutes([approve(5n), entry]);
  checkPinnedRoutes([entry]);
  for (const list of [
    [approve(6n), entry],
    [approve(5n)],
    [entry, entry],
    [{ ...entry, tx: { ...tx, value: "0x1" } }],
    [{ ...entry, tx: { ...tx, to: sell } }],
    [{ ...entry, tx: { ...tx, data: "0x12345678" } }],
    [{ ...entry, rescueOutput: { ...entry.rescueOutput!, recipient: from } }],
    [{ ...entry, rescueOutput: { ...entry.rescueOutput!, minimum: "1" } }],
    [{ ...entry, reviewExpiresAt: entry.reviewExpiresAt! + 1 }],
  ])
    assert.throws(() => checkPinnedRoutes(list));
  assert.throws(() => pinRescueQuote(request, { ...quote, minBuyAmount: "0" }));
  assert.throws(() => pinRescueQuote(request, { ...quote, issues: { permit2Approval: { token: sell, spender } } }));
  assert.deepEqual(rescueSwapReceipts([approve(5n), entry, swap()], 1), {
    recipient,
    assets: [{ kind: "erc20", token: buy, amount: "94", id: "0" }],
  });
});

test("manual Socket quote requires the receiver in the payload and tracks the exact destination route", () => {
  const bridgeRequest = {
    type: "fetchBridgeQuote",
    userAddress: from,
    receiverAddress: recipient,
    originChainId: 1,
    destinationChainId: 8453,
    inputToken: sell,
    outputToken: buy,
    inputAmount: "5",
  } as const;
  const response = (data: string) =>
    ({
      result: {
        manualRoutes: [
          {
            quoteId: "q",
            txData: { ...tx, data },
            output: { token: { address: buy, chainId: 8453 }, minAmountOut: "8", amount: "9" },
          },
        ],
      },
    }) as BungeeQuoteResponse;
  assert.throws(() => pinRescueQuote(bridgeRequest, response("0xdeadbeef")));
  const { rescueOutput, reviewExpiresAt } = pinRescueQuote(bridgeRequest, response(tx.data));
  const bridge = {
    requestHash: "q",
    sourceChainId: 1,
    destinationChainId: 8453,
    receiverAddress: recipient,
    destinationChainName: "Base",
  };
  const entry = { ...swap(), rescueOutput, reviewExpiresAt, bridge };
  checkPinnedRoutes([entry]);
  assert.equal(rescueSwapReceipts([entry], 1), undefined);
  assert.throws(() => checkPinnedRoutes([{ ...entry, bridge: { ...bridge, requestHash: "other" } }]));
  assert.throws(() => checkPinnedRoutes([{ ...entry, bridge: { ...bridge, receiverAddress: from } }]));
});

test("ordinary multi-token send checks direct transfers and allows same-seed destinations", async (t) => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  t.after(() => {
    if (old) Object.defineProperty(globalThis, "chrome", old);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  const accounts: Account[] = [source];
  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: {
      storage: { local: { get: async () => ({ accounts }) } },
    },
  });
  const token = {
    ...send(),
    rescueOutput: { ...send().rescueOutput!, token: sell },
    tx: {
      ...tx,
      to: sell,
      data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, 2n] }),
    },
  };
  const entries = [send(), token];
  await validateRescueSwap(entries, source, 1);
  assert.deepEqual(
    rescueSwapReceipts(entries, 1)?.assets.map((a) => a.token),
    [zeroAddress, sell],
  );
  await assert.rejects(validateRescueSwap([send(from)], source, 1));
  await assert.rejects(validateRescueSwap([send(), swap()], source, 1));
  await assert.rejects(
    validateRescueSwap([{ ...token, tx: { ...token.tx, data: token.tx.data + "00" } }], source, 1),
  );
  await assert.rejects(validateRescueSwap(entries, source, 56));
  await assert.rejects(validateRescueSwap([{ ...swap(), reviewExpiresAt: Date.now() - 1 }], source, 1));
  accounts.push({ ...source, id: "other", address: recipient, derivationIndex: 1, compromised: undefined });
  await validateRescueSwap(entries, source, 1);
  accounts[1] = { ...accounts[1], compromised: true };
  await assert.rejects(validateRescueSwap(entries, source, 1));
  accounts[1] = { ...source, id: "other", address: recipient, seedGroupId: "different" };
  await assert.rejects(validateRescueSwap(entries, source, 1));
});

test("rescue pins never extend the provider deadline", () => {
  const reviewExpiresAt = Date.now() + 30000;
  assert.equal(pinRescueQuote(request, { ...quote, reviewExpiresAt }).reviewExpiresAt, reviewExpiresAt);
  for (const invalid of [Date.now(), Infinity, NaN]) {
    assert.throws(() => pinRescueQuote(request, { ...quote, reviewExpiresAt: invalid }));
  }
});
