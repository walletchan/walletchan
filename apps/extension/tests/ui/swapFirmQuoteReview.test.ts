import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { randomUUID } from "node:crypto";
import ts from "typescript";
import * as priceImpact from "../../src/components/Swap/priceImpact";
import { formatUnits } from "viem";
import { reviewedSwapEntries } from "../../src/constants/swapSubmission";
import { getSwapSubmissionKind, walletBroadcastsSwap } from "../../src/components/Swap/swapSubmissionModel";

// Exercise the real preparation and review hooks; only React scheduling and
// external quote/submission boundaries are replaced with deterministic doubles.
function harness(accountType = "privateKey", isBridge = false, expiresAt?: number) {
  const slots: any[] = [];
  let cursor = 0;
  let dirty = false;
  let executions = 0;
  let proposals = 0;
  let preparations = 0;
  let bunkerRequests = 0;
  let failRefresh = false;
  let buyAmount = "80";
  let sellAmount = "100";
  let feeFields = {};
  let timer: { run: () => void; delay: number } | undefined;
  const network = { swapUseRpc: false, rpcUrl: "https://custom.example" };
  let submittedRpc: string | undefined;
  const react = {
    useMemo: (read: () => unknown) => read(),
    useEffect(effect: () => void | (() => void)) {
      const index = cursor++;
      slots[index]?.();
      slots[index] = effect();
    },
    useRef(value: unknown) {
      const index = cursor++;
      return slots[index] ??= { current: value };
    },
    useState(value: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = value;
      return [slots[index], (next: any) => {
        slots[index] = typeof next === "function" ? next(slots[index]) : next;
        dirty = true;
      }];
    },
  };
  const prepare = async () => {
    preparations++;
    if (failRefresh) throw new Error("Quote unavailable");
    return {
      transactions: [{ ...(isBridge ? { bridge: {} } : { swapMeta: {} }), tx: { to: "0x1", data: "0x", value: "0", chainId: 1 } }],
      expiresAt, quote: { buyAmount, sellAmount, ...feeFields }, batchTx: null, delegation: null,
    };
  };
  const mocks: Record<string, unknown> = {
    react, viem: { formatUnits }, "./priceImpact": priceImpact,
    "./nativeMax": { applyNativeMax: () => assert.fail("Unexpected MAX adjustment") },
    "@/hooks/useThemedToast": { useThemedToast: () => () => {} },
    "./swapSubmissionModel": {
      // The unbundled test runtime disables GridPlus. Model the Chromium build.
      getSwapSubmissionKind: (type: string, bridge: boolean) =>
        type === "gridplus" ? "walletExecution" : getSwapSubmissionKind(type as Parameters<typeof getSwapSubmissionKind>[0], bridge),
      walletBroadcastsSwap,
    },
    "@/constants/swapSubmission": { reviewedSwapEntries },
    "@/contexts/NetworksContext": { useNetworks: () => ({ networksInfo: network }) },
    "@/lib/chains": { getResolvedChainById: (_id: number, value: unknown) => value },
    "./prepareSameChainSwap": { prepareSameChainSwap: prepare },
    "./prepareBridgeSwap": { prepareBridgeSwap: prepare },
    "./executePreparedSwap": { executePreparedSwap: async ({ transactions }: any) => { submittedRpc = transactions[0].reviewedSwapRpc; executions++; return true; } },
    "./safeSwapProposal": { createBunkerSwapRequest: async (_input: unknown, id: string) => { bunkerRequests++; return id; }, createSafeSwapProposal: async () => { proposals++; return "proposal"; } },
  };
  function load(name: string) {
    const exports = {};
    const source = readFileSync(new URL(`../../src/components/Swap/${name}.ts`, import.meta.url), "utf8");
    vm.runInNewContext(ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText, {
      setTimeout(run: () => void, delay: number) { return timer = { run, delay }; },
      clearTimeout() { timer = undefined; },
      exports, Date, crypto: { randomUUID },
      require: (name: string) => {
        assert.ok(name in mocks, `Unexpected dependency: ${name}`);
        return mocks[name];
      },
    });
    return exports as any;
  }
  mocks["./useSwapPriceImpactDecision"] = load("useSwapPriceImpactDecision");
  const { usePreparedSwap: prepareSwapController } = load("usePreparedSwap");
  const options = {
    sellToken: { contractAddress: "native", decimals: 0, priceUsd: 1 },
    buyTokenInfo: { decimals: 0 }, buyTokenPriceUsd: 1,
    buyTokenAddress: "0x2", sellTokenAmount: "100",
    quote: { buyAmount: "98", sellAmount: "100" },
    accountId: "account", accountType, fromAddress: "0x3",
    sellChainId: 1, buyChainId: isBridge ? 8453 : 1, isBridge,
    chainName: "Ethereum", resolvedBuyChainName: "Base", slippageBps: 50,
    onSwapInitiated() {}, onSafeProposalCreated() {},
  };
  const render = () => {
    let result: any;
    do {
      cursor = 0; dirty = false;
      result = prepareSwapController(options);
    } while (dirty);
    return result;
  };
  return {
    render, options, network, submittedRpc: () => submittedRpc, timer: () => timer,
    quote(buy: string, sell = "100") { buyAmount = buy; sellAmount = sell; },
    fees(fields: priceImpact.ImpactQuote["fees"]) {
      feeFields = { fees: fields, sellToken: "native", buyToken: options.buyTokenAddress, feeBps: "40" };
    },
    failRefresh() { failRefresh = true; },
    counts: () => ({ executions, proposals, preparations }),
    bunkerRequests: () => bunkerRequests,
  };
}

test("saving the swap drawer updates the same review and pins only wallet-broadcast swaps", async () => {
  for (const account of ["privateKey", "ledger", "trezor", "bankr"]) {
    const h = harness(account);
    h.quote("99");
    await h.render().stagePlan();
    const initial = h.render();
    assert.equal(initial.preparedTransactions[0].reviewedSwapRpc, undefined);
    h.network.swapUseRpc = true;
    const review = h.render();
    assert.equal(review.preparedRequestId, initial.preparedRequestId);
    const expected = account === "bankr" ? undefined : h.network.rpcUrl;
    assert.equal(review.preparedTransactions[0].reviewedSwapRpc, expected);
    h.network.swapUseRpc = false;
    assert.equal(h.render().preparedTransactions[0].reviewedSwapRpc, undefined);
    h.network.swapUseRpc = true;
    await h.render().confirm("native", null);
    assert.equal(h.submittedRpc(), expected);
    assert.equal(h.counts().executions, 1);
  }
});

for (const account of ["privateKey", "seedPhrase", "bankr", "ledger", "trezor", "gridplus", "safe"]) {
  test(`${account}: firm quote loss blocks submission until explicitly acknowledged`, async () => {
    const h = harness(account);
    await h.render().stagePlan();
    let review = h.render();
    assert.equal(review.showConfirmation, true);
    assert.equal(review.impactReview.outputUsd, 80);
    assert.equal(review.impactReview.priceImpact, 20);
    assert.equal(h.counts().proposals, 0, "preparation must not create a Safe proposal");
    await review.confirm("native", null);
    assert.equal(h.counts().executions + h.counts().proposals, 0);
    review.impactReview.decision.setAcknowledged(true);
    review = h.render();
    await review.confirm("native", null);
    assert.equal(h.counts().executions, account === "safe" ? 0 : 1);
    assert.equal(h.counts().proposals, account === "safe" ? 1 : 0);
    await review.confirm("native", null);
    assert.equal(h.counts().executions + h.counts().proposals, 1, "consumed review cannot submit twice");
  });
}

test("expired local reviews require refresh even when the tab timer was suspended", async t => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  for (const bridge of [false, true]) {
    const h = harness(bridge ? "seedPhrase" : "privateKey", bridge);
    h.quote("99");
    await h.render().stagePlan();
    const old = h.render();
    assert.equal(old.quoteExpired, false);
    assert.equal(old.noteRequestId, old.preparedRequestId);
    assert.equal(h.timer()?.delay, 90_000);
    now += 90_000;
    if (bridge) h.timer()?.run(); // The swap case simulates a background tab with a delayed timer.
    await old.confirm("native", null);
    assert.equal(h.counts().executions, 0);
    assert.equal(h.render().quoteExpired, true);
    await h.render().stagePlan();
    assert.equal(h.render().quoteExpired, false);
    assert.notEqual(h.render().preparedRequestId, old.preparedRequestId);
    assert.equal(h.render().noteRequestId, old.noteRequestId);
    await h.render().confirm("native", null);
    assert.equal(h.counts().executions, 1);
  }
});

test("bridge refresh resets acknowledgement even for identical amounts and rejects stale callbacks", async () => {
  const h = harness("seedPhrase", true);
  await h.render().stagePlan();
  h.render().impactReview.decision.setAcknowledged(true);
  const old = h.render();
  await old.stagePlan();
  let next = h.render();
  assert.notEqual(next.preparedRequestId, old.preparedRequestId);
  assert.equal(next.impactReview.decision.blocked, true);
  await next.confirm("native", null);
  next.impactReview.decision.setAcknowledged(true);
  next = h.render();
  await old.confirm("native", null);
  assert.equal(h.counts().executions, 0);
  await next.confirm("native", null);
  assert.equal(h.counts().executions, 1);
});

test("failed refresh invalidates the previously acknowledged quote", async () => {
  const h = harness();
  await h.render().stagePlan();
  h.render().impactReview.decision.setAcknowledged(true);
  const old = h.render();
  h.failRefresh();
  await old.stagePlan();
  assert.equal(h.render().showConfirmation, false);
  await old.confirm("native", null);
  assert.equal(h.counts().executions, 0);
});

test("review uses the firm sell amount after balance clamping; low impact needs no checkbox", async () => {
  const h = harness();
  h.quote("79", "80");
  await h.render().stagePlan();
  const review = h.render();
  assert.equal(review.preparedSellAmount, "80");
  assert.equal(review.preparedSellUsd, 80);
  assert.equal(review.impactReview.priceImpact, 1.25);
  assert.equal(review.impactReview.decision.blocked, false);
  await review.confirm("native", null);
  assert.equal(h.counts().executions, 1);
});

test("price changes and cancellation invalidate approval", async () => {
  const h = harness();
  await h.render().stagePlan();
  h.render().impactReview.decision.setAcknowledged(true);
  const old = h.render();
  h.options.buyTokenPriceUsd = 0.5;
  const changed = h.render();
  assert.equal(changed.impactReview.decision.blocked, true);
  await old.confirm("native", null);
  changed.impactReview.decision.setAcknowledged(true);
  const acknowledged = h.render();
  acknowledged.cancel();
  await acknowledged.confirm("native", null);
  assert.equal(h.counts().executions, 0);
});

for (const [account, bridge] of [["impersonator", false], ["safe", true]] as const) {
  test(`${account} bridge=${bridge}: unsupported paths never prepare or submit`, async () => {
    const h = harness(account, bridge);
    await h.render().stagePlan();
    await h.render().confirm("native", null);
    assert.deepEqual(h.counts(), { executions: 0, proposals: 0, preparations: 0 });
  });
}


test("Bunker review stages one unsigned request and never uses Safe proposals or EOA submission", async () => {
  const h = harness("safeBunker");
  await h.render().stagePlan();
  let review = h.render();
  assert.equal(review.showConfirmation, true);
  assert.equal(h.bunkerRequests(), 1);
  assert.equal(review.impactReview.decision.blocked, true);
  review.impactReview.decision.setAcknowledged(true);
  review = h.render();
  await review.confirm("native", null);
  assert.equal(h.counts().proposals + h.counts().executions, 0, "only Bunker confirmation may release a signature");
});

test("a new swap after cancelling has its own note", async () => {
  const h = harness();
  await h.render().stagePlan();
  const review = h.render();
  review.cancel();
  await h.render().stagePlan();
  assert.notEqual(h.render().noteRequestId, review.noteRequestId);
});

test("all signers stop at the earlier API deadline even if the review timer was suspended", async t => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  for (const type of ["privateKey", "seedPhrase", "bankr", "ledger", "trezor", "gridplus", "keycardShell", "safe"]) {
    const h = harness(type, false, now + 48000);
    h.quote("99");
    await h.render().stagePlan();
    const review = h.render();
    assert.equal(review.preparedTransactions[0].reviewExpiresAt, now + 48000, type);
    now += 48000;
    await review.confirm("native", null);
    assert.equal(h.render().quoteExpired, true, type);
    assert.equal(h.counts().executions + h.counts().proposals, 0, type);
  }
});

test("firm bridge review excludes only its own wallet fee and keeps the net receive value", async () => {
  const h = harness("seedPhrase", true);
  h.options.buyTokenAddress = "0x" + "ee".repeat(20);
  h.quote("9680", "10000");
  h.fees({ integratorFee: { token: h.options.buyTokenAddress, chainId: 1, amount: "40", type: "volume" } });
  await h.render().stagePlan();
  const first = h.render().impactReview;
  assert.equal(first.outputUsd, 9680);
  assert.equal(first.priceImpact.toFixed(2), "2.81");
  assert.equal(first.decision.blocked, false);
  h.fees({});
  await h.render().stagePlan();
  const next = h.render().impactReview;
  assert.equal(next.priceImpact, 3.2);
  assert.equal(next.decision.blocked, true);
});
