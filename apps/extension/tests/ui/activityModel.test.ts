import { activityDateRange, searchActivityPage, transactionMatcher } from "../../src/components/Activity/activitySearch";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import type { CompletedTransaction } from "../../src/chrome/txHistoryStorage";
import {
  formatActivityAmount,
  formatActivityFunctionName,
  getActivityPresentation,
  getActivityStatusModel,
  groupActivityByDate,
  isShieldActivityTransaction,
  needsWalletConnectCheck,
} from "../../src/components/Activity/activityModel";
import { approvalToken, buildActivityAddressLabels, getBatchSendIdentity, isGroupedSwap } from "../../src/components/Activity/activityIdentityModel";
import { isTransactionVisibleInActivityScope } from "../../src/components/Activity/activityScopeModel";

const transaction = (
  overrides: Partial<CompletedTransaction>,
): CompletedTransaction =>
  ({
    id: "tx",
    createdAt: 0,
    origin: "https://app.example.com",
    chainId: 8453,
    chainName: "Base",
    status: "success",
    tx: { from: "0x0000000000000000000000000000000000000001" },
    ...overrides,
  }) as CompletedTransaction;

test("only unresolved WalletConnect failures prompt a wallet check", () => {
  const tx = transaction({ accountType: "walletConnect", status: "failed", broadcastUncertain: true });
  assert.equal(needsWalletConnectCheck(tx), true);
  assert.equal(needsWalletConnectCheck({ ...tx, broadcastUncertain: false }), false);
  assert.equal(needsWalletConnectCheck({ ...tx, status: "pending" }), false);
  assert.equal(needsWalletConnectCheck({ ...tx, status: "success" }), false);
  assert.equal(needsWalletConnectCheck({ ...tx, accountType: "privateKey" }), false);
});

test("activity amount formatting stays compact without losing ordinary precision", () => {
  assert.equal(formatActivityAmount("1234.5000009"), "1,234.5");
  assert.equal(formatActivityAmount("0.0000001234"), "0.0000001234");
  assert.equal(formatActivityAmount("0.0000001234", true), "0.0₆1234");
  assert.equal(formatActivityAmount("0.000000001337"), "0.000000001337");
  assert.equal(formatActivityAmount("0.000000001337", true), "0.0₈1337");
  assert.equal(formatActivityAmount("25.00000000000000001"), "25");
  assert.equal(formatActivityAmount("10000000000"), "10.00B");
  assert.equal(formatActivityAmount("12300000000000"), "1.23e13");
});

test("activity uses wei only for exact five-digit-or-smaller 18-decimal amounts", () => {
  const oneWei = getActivityPresentation(
    transaction({
      chainId: 8453,
      transferMeta: {
        recipient: "0x1111111111111111111111111111111111111111",
        amount: "0.000000000000000001",
        symbol: "ETH",
        tokenLogo: null,
      },
    }),
  );
  assert.equal(oneWei.value, "−1 wei");

  const maxWei = getActivityPresentation(
    transaction({
      chainId: 8453,
      transferMeta: {
        recipient: "0x1111111111111111111111111111111111111111",
        amount: "0.000000000000099999",
        symbol: "ETH",
        tokenLogo: null,
      },
    }),
  );
  assert.equal(maxWei.value, "−99,999 wei");

  const aboveWeiCutoff = getActivityPresentation(
    transaction({
      chainId: 8453,
      transferMeta: {
        recipient: "0x1111111111111111111111111111111111111111",
        amount: "0.0000000000001",
        symbol: "ETH",
        tokenLogo: null,
      },
    }),
  );
  assert.equal(aboveWeiCutoff.value, "−0.0000000000001 ETH");
  assert.equal(aboveWeiCutoff.compactValue, "−0.0₁₂1 ETH");
});

test("activity function labels use readable sentence case", () => {
  assert.equal(formatActivityFunctionName("setPrimaryName"), "Set primary name");
  assert.equal(formatActivityFunctionName("multicall"), "Multicall");
});

test("Safe executor activity uses its durable Safe identity", () => {
  const tx = transaction({
    functionName: "Execute Safe Tx #13",
    safeExecutionMeta: {
      safeAddress: "0x1111111111111111111111111111111111111111",
      nonce: 13,
    },
  });

  assert.deepEqual(getActivityPresentation(tx), {
    originHostname: "app.example.com",
    intent: "Execute Safe Tx #13",
    context: "app.example.com",
    value: null,
    compactValue: null,
  });
});

test("activity grouping labels today, yesterday, and older dates", () => {
  const today = new Date(2026, 6, 13, 12);
  const groups = groupActivityByDate(
    [
      transaction({ id: "today", createdAt: new Date(2026, 6, 13, 8).getTime() }),
      transaction({ id: "yesterday", createdAt: new Date(2026, 6, 12, 8).getTime() }),
      transaction({ id: "older", createdAt: new Date(2026, 6, 1, 8).getTime() }),
    ],
    today,
  );

  assert.deepEqual(groups.slice(0, 2).map((group) => group.label), [
    "Today",
    "Yesterday",
  ]);
  assert.equal(groups[2]?.txs[0]?.id, "older");
});

test("bridge and force-inclusion status remain independently represented", () => {
  const model = getActivityStatusModel(
    transaction({
      status: "pending",
      forceInclusionMeta: { l2Confirmed: false },
      bridge: { bungeeStatusCode: 3 },
    } as Partial<CompletedTransaction>),
  );

  assert.equal(model.isForcePendingL2, true);
  assert.equal(model.isBridge, true);
  assert.equal(model.bridgeFulfilled, true);
});

test("send presentation keeps intent, counterparty context, and signed value", () => {
  const presentation = getActivityPresentation(
    transaction({
      transferMeta: {
        amount: "1.25",
        symbol: "USDC",
      },
      clearSignedMeta: {
        kind: "transfer",
        tokenSymbol: "USDC",
        amount: "1.25",
        counterparty: "0x1111111111111111111111111111111111111111",
      },
    } as Partial<CompletedTransaction>),
  );

  assert.equal(presentation.intent, "Send USDC");
  assert.match(presentation.context, /To 0x1111\.\.\.1111/);
  assert.equal(presentation.value, "−1.25 USDC");
});

test("activity address labels rebuild from wallet names and live contacts", () => {
  const recipient = "0x1111111111111111111111111111111111111111";
  const account = {
    id: "recipient",
    type: "privateKey" as const,
    address: recipient,
    displayName: "Savings wallet",
    createdAt: 0,
  };
  const tx = transaction({
    transferMeta: {
      recipient,
      amount: "1.25",
      symbol: "USDC",
      tokenLogo: null,
    },
    clearSignedMeta: {
      kind: "transfer",
      tokenSymbol: "USDC",
      amount: "1.25",
      counterparty: recipient,
      counterpartyLabel: "Historical label",
    },
  });

  const accountLabels = buildActivityAddressLabels([account], []);
  assert.equal(
    getActivityPresentation(tx, accountLabels).context,
    "To Savings wallet · app.example.com",
  );

  const contactLabels = buildActivityAddressLabels([account], [
    { address: recipient, label: "Treasury contact" },
  ]);
  assert.equal(
    getActivityPresentation(tx, contactLabels).context,
    "To Treasury contact · app.example.com",
  );

  const editedLabels = buildActivityAddressLabels(
    [{ ...account, displayName: "Renamed wallet" }],
    [{ address: recipient, label: "Operations contact" }],
  );
  assert.equal(
    getActivityPresentation(tx, editedLabels).context,
    "To Operations contact · app.example.com",
  );
});

test("transfer-only history resolves its recipient from current identities", () => {
  const recipient = "0x2222222222222222222222222222222222222222";
  const tx = transaction({
    origin: "WalletChan",
    transferMeta: {
      recipient,
      amount: "0.5",
      symbol: "ETH",
      tokenLogo: null,
    },
  });
  const before = getActivityPresentation(tx);
  assert.equal(before.context, "To 0x2222...2222");

  const after = getActivityPresentation(
    tx,
    buildActivityAddressLabels(
      [
        {
          id: "new-account",
          type: "seedPhrase",
          address: recipient,
          displayName: "Newly added account",
          seedGroupId: "seed",
          derivationIndex: 1,
          createdAt: 0,
        },
      ],
      [],
    ),
  );
  assert.equal(after.context, "To Newly added account");
});

test("cancellation activity uses the wallet action without redundant context", () => {
  const presentation = getActivityPresentation(
    transaction({
      origin: "WalletChan",
      functionName: "Cancel Transaction",
      replacement: {
        kind: "cancel",
        originalTxId: "original",
        originalTxHash: `0x${"ab".repeat(32)}`,
        nonce: 7,
        minimumMaxFeePerGas: "100",
        minimumMaxPriorityFeePerGas: "10",
      },
    }),
  );

  assert.equal(presentation.intent, "Cancel Transaction");
  assert.equal(presentation.context, "");
  assert.equal(presentation.value, null);
});

test("context-free activity rows vertically center their title with the mark", async () => {
  const source = await readFile(
    new URL(
      "../../src/components/Activity/ActivityItem.tsx",
      import.meta.url,
    ),
    "utf8",
  );

  assert.match(
    source,
    /gridRow=\{!presentation\.context \? "1 \/ span 2" : undefined\}/,
  );
  assert.match(source, /minH=\{!presentation\.context \? "40px" : undefined\}/);
});

test("Shield activity presents amount and durable Privacy Pools progress", () => {
  const tx = transaction({
    id: "shield-operation",
    origin: "WalletChan Shield",
    chainId: 11_155_111,
    chainName: "Sepolia",
    privacyShieldMeta: {
      version: 1,
      operationId: "shield-operation",
      state: "awaiting_asp",
      updatedAt: 10,
      amountWei: "3000000000000000",
      shieldedAmountWei: "2970000000000000",
    },
  });

  assert.deepEqual(getActivityPresentation(tx), {
    originHostname: null,
    intent: "Shield ETH",
    context: "Compliance check pending",
    value: "+0.003 ETH",
    compactValue: "+0.003 ETH",
  });
  assert.deepEqual(getActivityStatusModel(tx).privacyShield, {
    context: "Compliance check pending",
    statusLabel: "Compliance check pending",
    tone: "warning",
    pending: true,
  });

  const ready = {
    ...tx,
    privacyShieldMeta: {
      ...tx.privacyShieldMeta!,
      state: "private_ready" as const,
      updatedAt: 20,
    },
  };
  assert.equal(getActivityPresentation(ready).context, "Ready to Unshield or Send");
  assert.equal(
    getActivityStatusModel(ready).privacyShield?.statusLabel,
    "Confirmed",
  );

  const withdrawn = {
    ...tx,
    privacyShieldMeta: {
      ...tx.privacyShieldMeta!,
      state: "ragequit_recovered" as const,
      updatedAt: 30,
    },
  };
  assert.equal(getActivityPresentation(withdrawn).context, "Withdrawn publicly");
  assert.equal(
    getActivityStatusModel(withdrawn).privacyShield?.statusLabel,
    "Withdrawn",
  );
});

test("Shield activity confirmation uses the transaction network", () => {
  const tx = transaction({
    id: "mainnet-shield-operation",
    origin: "WalletChan Shield",
    chainId: 1,
    chainName: "Ethereum",
    privacyShieldMeta: {
      version: 1,
      operationId: "mainnet-shield-operation",
      state: "submitted",
      updatedAt: 10,
      amountWei: "10050251256281407",
      shieldedAmountWei: "10000000000000000",
    },
  });

  assert.equal(getActivityPresentation(tx).context, "Confirming on Ethereum");
  assert.equal(
    getActivityStatusModel(tx).privacyShield?.context,
    "Confirming on Ethereum",
  );
});

test("Shield recovery keeps the shared private activity identity", () => {
  const recovery = transaction({
    origin: "WalletChan Shield Recovery",
    chainId: 11_155_111,
    chainName: "Sepolia",
    functionName: "Recover Shield balance",
  });

  assert.equal(isShieldActivityTransaction(recovery), true);
  assert.equal(isShieldActivityTransaction(transaction({ origin: "WalletChan Shield" })), true);
  assert.equal(
    isShieldActivityTransaction(transaction({ origin: "WalletChan Public Exit" })),
    true,
  );
  assert.equal(
    isShieldActivityTransaction(transaction({
      origin: "https://app.example.com",
      privacyRagequitMeta: { version: 1 },
    })),
    true,
  );
  assert.equal(
    isShieldActivityTransaction(transaction({
      origin: "https://walletchan-public-exit.example.com",
    })),
    false,
  );
  assert.equal(isShieldActivityTransaction(transaction({})), false);
  assert.deepEqual(getActivityPresentation(recovery), {
    originHostname: null,
    intent: "Shield Recovery",
    context: "Recover Shield balance",
    value: null,
    compactValue: null,
  });

  assert.equal(
    getActivityPresentation(transaction({
      origin: "WalletChan Public Exit",
      privacyRagequitMeta: { version: 1 },
    })).intent,
    "Public Exit",
  );
});

test("signer-owned privacy transactions remain visible in Public Activity", () => {
  const shield = transaction({
    origin: "WalletChan Shield",
    privacyShieldMeta: {
      version: 1,
      operationId: "shield-operation",
      state: "submitted",
      updatedAt: 1,
      amountWei: "10000000000000000",
      shieldedAmountWei: "9900000000000000",
    },
  });
  const singleRagequit = transaction({
    origin: "WalletChan Shield Recovery",
    privacyRagequitMeta: { version: 1 },
  });
  const batchRagequit = transaction({
    origin: "WalletChan Public Exit",
    privacyRagequitMeta: { version: 1 },
  });
  const receiverPaidUnshield = transaction({
    origin: "WalletChan Receiver-paid Unshield",
    privacyUnshieldMeta: { version: 1 },
  });
  const ordinary = transaction({});

  for (const tx of [
    shield,
    singleRagequit,
    batchRagequit,
    receiverPaidUnshield,
    ordinary,
  ]) {
    assert.equal(isTransactionVisibleInActivityScope(tx, "public"), true);
  }

  assert.equal(isTransactionVisibleInActivityScope(shield, "private"), true);
  assert.equal(isTransactionVisibleInActivityScope(singleRagequit, "private"), true);
  assert.equal(isTransactionVisibleInActivityScope(batchRagequit, "private"), true);
  assert.equal(
    isTransactionVisibleInActivityScope(receiverPaidUnshield, "private"),
    false,
  );
  assert.equal(isTransactionVisibleInActivityScope(ordinary, "private"), false);
  assert.equal(
    getActivityPresentation(receiverPaidUnshield).intent,
    "Unshield ETH",
  );
});

test("history names require verification on the transaction network", () => {
  const meta = {
    kind: "transfer" as const,
    counterparty: "0x1111111111111111111111111111111111111111",
    counterpartyEns: "onshow.eth",
    amount: "1",
    tokenSymbol: "USDC",
  };
  assert.equal(getActivityPresentation(transaction({clearSignedMeta: meta})).context, "To 0x1111...1111 · app.example.com");
  assert.equal(getActivityPresentation(transaction({clearSignedMeta: {...meta, counterpartyEnsChainId: 1}})).context, "To 0x1111...1111 · app.example.com");
  assert.equal(getActivityPresentation(transaction({clearSignedMeta: {...meta, counterpartyEnsChainId: 8453}})).context, "To onshow.eth · app.example.com");
});

test("existing Bunker recovery history displays owner rotation with wallet identity", () => {
  const tx = transaction({ origin: "Bunker recovery", functionName: "Recover Bunker owner",
    safeBunkerMeta: { kind: "recovery", calls: [] } });
  assert.deepEqual(getActivityPresentation(tx), { originHostname: null, intent: "Owner rotation",
    context: "WalletChan", value: null, compactValue: null });
});

const pair = { sellTokenSymbol: "ETH", sellTokenLogo: null, buyTokenSymbol: "USDC", buyTokenLogo: null };
const router = { kind: "erc7730", intent: "Run with token allowance", contractName: "AllowanceHolder" } as const;
const arbToBase = { sourceChainId: 42161, destinationChainId: 8453, destinationChainName: "Base" };

test("Gas Tank intent wins over bridge, swap, and transfer labels, including saved approvals without a logo", () => {
  const token = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";
  const tx = transaction({origin:"Gas Tank top up", chainName:"Arbitrum", chainId:42161});
  for (const kind of ["direct", "swap", "bridge"] as const) {
    const model = getActivityPresentation({...tx, bridge:kind === "bridge" ? arbToBase : undefined,
      swapMeta:{...pair,tankFunding:{kind, recipient:token,output:"1999000",minimum:"1980000"}}});
    assert.equal(model.intent,"Gas Tank top up");
    assert.equal(model.context,"Arbitrum");
  }
  const approval = {...tx, origin:"Approve USDC", favicon:null, tx:{...tx.tx,to:token}};
  assert.ok(approvalToken(approval)?.logoUrl);
  assert.equal(approvalToken({...approval,chainId:1}),undefined);
  assert.equal(approvalToken({...approval,origin:"https://example.org"}),undefined);
});

test("the bridge intent survives a router descriptor without changing standalone clear signing", () => {
  const tx = transaction({ origin: "Bridge ETH → Base", chainId: 42161, chainName: "Arbitrum",
    bridge: arbToBase, swapMeta: pair, functionName: "runWithTokenAllowance", clearSignedMeta: router });
  assert.deepEqual(getActivityPresentation(tx), { intent: "Bridge ETH → Base", context: "Arbitrum",
    originHostname: null, value: null, compactValue: null });
  assert.equal(isGroupedSwap(tx), false);
  assert.equal(getActivityPresentation({ ...tx, swapMeta: undefined }).intent, "Bridge ETH → Base");
  assert.equal(getActivityPresentation(transaction({ clearSignedMeta: router })).intent, router.intent);
  assert.equal(getActivityPresentation(transaction({ swapMeta: pair, clearSignedMeta: router })).intent, "Swap ETH → USDC");
});

test("grouped Send uses ordered symbols, including tokens beyond the logo stack", () => {
  const batch = transaction({ origin: "Send 4 tokens", functionName: "Batch: transfer, transfer, transfer, transfer" });
  const sendTokens = ["USDC", "ETH", "UNI", "wstETH"].map(symbol => ({ symbol }));
  assert.deepEqual(getActivityPresentation({ ...batch, sendTokens }), {
    intent: batch.origin, context: "USDC, ETH, UNI, wstETH", originHostname: null, value: null, compactValue: null,
  });
  assert.equal(getBatchSendIdentity({ ...batch, sendTokens })?.action, "Send USDC, ETH, UNI, wstETH");
  assert.equal(getActivityPresentation(batch).context, "Base");
  assert.equal(getActivityPresentation({ ...batch, sendTokens: [{ native: true }, { symbol: "USDC" }] }).context, "ETH, USDC");
  const dapp = transaction({ functionName: batch.functionName });
  assert.equal(getActivityPresentation(dapp).context, "app.example.com");
});

test("grouped Activity uses the output mark and preserves input identity when available", () => {
  const swapMeta = { ...pair, sellTokenSymbol: "2 tokens" };
  const legacy = transaction({ origin: "Swap 2 tokens → USDC", swapMeta, functionName: "Batch: approve, swap" });
  assert.equal(isGroupedSwap(legacy), true);
  assert.equal(getActivityPresentation(legacy).context, "Base");
  const swap = { ...legacy, swapMeta: { ...swapMeta, sellTokenSymbols: ["USDT", "AERO"] } };
  assert.equal(getActivityPresentation(swap).intent, "Swap 2 tokens → USDC");
  assert.equal(getActivityPresentation(swap).context, "USDT, AERO");
  const routes = ["ETH", "USDT"].map(symbol => ({ symbol, requestHash: symbol }));
  const bridge = transaction({ origin: "Bridge 2 tokens → Base", chainId: 42161, chainName: "Arbitrum",
    swapMeta, bridge: { ...arbToBase, routes }, clearSignedMeta: router });
  assert.equal(isGroupedSwap(bridge), true);
  assert.equal(getActivityPresentation(bridge).intent, "Bridge 2 tokens → Base");
  assert.equal(getActivityPresentation(bridge).context, "ETH, USDT");
});

test("Activity matches words across displayed fields and untruncated note text", () => {
  const row = transaction({ swapMeta: pair, note: "December\ntreasury rebalance", txHash: "0xabcdef" });
  const matches = (query: string) => transactionMatcher(query, new Map(), () => ({
    label: "app.example.com", resolvedName: "dex.eth",
  }));
  assert.ok(matches("SWAP usdc Base confirmed")(row));
  assert.ok(matches("example.com December rebalance abcdef")(row));
  assert.ok(matches("dex.eth 8453")(row));
  assert.ok(!matches("swap usdc failed")(row));
  assert.ok(matches("bridge base")(transaction({ bridge: arbToBase, chainName: "Arbitrum" })));
});

test("Activity scans older pages and resumes after the last match without losing the lookahead", async () => {
  const rows = Array.from({ length: 110 }, (_, i) => transaction({ id: String(i), createdAt: 110 - i }));
  const read = async (cursor: { id: string } | null) => {
    const start = cursor ? Number(cursor.id) + 1 : 0;
    const items = rows.slice(start, start + 100);
    const last = items.at(-1)!;
    return { items, hasMore: start + items.length < rows.length, nextCursor: { id: last.id, createdAt: last.createdAt } };
  };
  const matches = (row: CompletedTransaction) => Number(row.id) >= 100 && Number(row.id) % 2 === 0;
  const first = await searchActivityPage(read, null, matches, () => true, 3);
  assert.ok(first?.hasMore);
  assert.deepEqual(first.items.map(row => row.id), ["100", "102", "104"]);
  const next = await searchActivityPage(read, first.nextCursor, matches, () => true, 3);
  assert.deepEqual(next?.items.map(row => row.id), ["106", "108"]);
  assert.equal(next?.hasMore, false);
  let current = true;
  assert.equal(await searchActivityPage(async cursor => {
    current = false;
    return read(cursor);
  }, null, () => assert.fail("obsolete page was searched"), () => current, 3), null);
});

test("Activity date bounds include the entire local day and support either endpoint", () => {
  const start = new Date(2026, 2, 8).getTime();
  const next = new Date(2026, 2, 9).getTime();
  const day = activityDateRange("2026-03-08", "2026-03-08")!;
  assert.deepEqual([start - 1, start, next - 1, next].map(day.includes), [false, true, true, false]);
  assert.ok(activityDateRange("", "2026-03-08")!.includes(start - 1));
  assert.ok(activityDateRange("2026-03-08", "")!.includes(next));
  assert.equal(activityDateRange("", ""), null);
});

test("Activity seeks to the end date and stops once pages pass the start date", async () => {
  const day = activityDateRange("2026-07-08", "2026-07-08")!;
  const row = transaction({ createdAt: day.start });
  const page = await searchActivityPage(async cursor => {
    assert.deepEqual(cursor, { createdAt: new Date(2026, 6, 9).getTime(), id: "" });
    return { items: [row, transaction({ createdAt: day.start - 1 })], hasMore: true,
      nextCursor: { createdAt: day.start - 1, id: "older" } };
  }, null, tx => day.includes(tx.createdAt), () => true, 30, day);
  assert.deepEqual(page, { items: [row], hasMore: false, nextCursor: null });
});
