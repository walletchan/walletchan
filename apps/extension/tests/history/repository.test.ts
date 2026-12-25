import assert from "node:assert/strict";
import test from "node:test";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import type { CompletedTransaction } from "../../src/chrome/history/types";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";

const ADDRESS_A = `0x${"a".repeat(40)}`;
const ADDRESS_B = `0x${"b".repeat(40)}`;

function transaction(
  id: string,
  overrides: Partial<CompletedTransaction> = {},
): CompletedTransaction {
  return {
    id,
    status: "processing",
    tx: { from: ADDRESS_A, to: ADDRESS_B, data: "0x12345678", value: "0x0", chainId: 8453 },
    origin: "https://dapp.example",
    favicon: null,
    chainName: "Base",
    chainId: 8453,
    createdAt: Date.now(),
    ...overrides,
  };
}

test("IndexedDB history migrates, compacts, pages, hydrates, and protects active rows", async () => {
  const originalIndexedDb = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  const originalKeyRange = Object.getOwnPropertyDescriptor(globalThis, "IDBKeyRange");
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: new IDBFactory() });
  Object.defineProperty(globalThis, "IDBKeyRange", { configurable: true, value: IDBKeyRange });
  const legacy = transaction("legacy", {
    createdAt: 40,
    status: "success",
    txHash: `0x${"1".repeat(64)}`,
    erc20FeePayment: { token: ADDRESS_B, amountWei: "5847" },
    assetChanges: {
      version: 2,
      blockNumber: "10",
      erc20Transfers: [],
      nftTransfers: [{
        token: ADDRESS_B,
        counterparty: ADDRESS_A,
        direction: "in",
        standard: "erc721",
        tokenId: "7",
        amount: "1",
        collectionName: "Must not persist",
        metadata: { name: "Must not persist", image: `data:image/png;base64,${"A".repeat(1000)}` },
      }],
    },
  });
  const harness = createChromeStorageHarness({ local: { txHistory: [legacy] } });
  try {
    const repository = await import("../../src/chrome/history/repository");
    const maintenance = await import("../../src/chrome/history/maintenance");
    const database = await import("../../src/chrome/history/database");

    const { transactionNote } = await import("../../src/chrome/history/notes");
    await assert.rejects(transactionNote("bad", "request", "x".repeat(2001)));
    await assert.rejects(transactionNote("bad", "history", { note: "invalid" }));
    const migrated = await repository.getTxById("legacy");
    assert.equal(harness.stores.local.txHistory, undefined);
    assert.equal(migrated?.tx.data, undefined);
    assert.equal(migrated?.calldataSelector, "0x12345678");
    assert.deepEqual(migrated?.erc20FeePayment, {
      token: ADDRESS_B,
      amountWei: "5847",
    });
    assert.deepEqual(migrated?.assetChanges?.nftTransfers?.[0], {
      token: ADDRESS_B,
      counterparty: ADDRESS_A,
      direction: "in",
      standard: "erc721",
      tokenId: "7",
      amount: "1",
    });

    await transactionNote("legacy", "history", "  Old receipt  ");
    assert.equal((await repository.getTxById("legacy"))?.note, "Old receipt");
    await transactionNote("legacy", "history", " ");
    assert.equal((await repository.getTxById("legacy"))?.note, undefined);
    await assert.rejects(transactionNote("missing", "history", "note"));
    await transactionNote("active", "request", "Deposit");
    await repository.addTxToHistory(transaction("active", { createdAt: 30 }));
    assert.equal((await repository.getTxById("active"))?.tx.data, "0x12345678");
    assert.equal((await repository.getTxById("active"))?.note, "Deposit");
    await transactionNote("active", "history", "Edited");
    const notificationCount = harness.runtimeMessages.length;
    const existing = await repository.addTxToHistoryIfAbsent(
      transaction("active", { status: "failed" }),
    );
    assert.equal(existing.note, "Edited");
    assert.equal(existing.status, "processing");
    assert.equal((await repository.getTxById("active"))?.status, "processing");
    assert.equal(harness.runtimeMessages.length, notificationCount);
    const broadcast = Date.now();
    await repository.updateTxInHistory("active", {
      status: "pending",
      txHash: `0x${"2".repeat(64)}`,
    });
    assert.equal((await repository.getTxById("active"))?.tx.data, undefined);

    const pendingSince = (await repository.getTxById("active"))?.pendingSince;
    assert.ok(pendingSince && pendingSince >= broadcast);
    await repository.updateTxInHistory("active", { status: "pending", broadcastUncertain: true });
    assert.equal((await repository.getTxById("active"))?.pendingSince, pendingSince);

    await transactionNote("group", "request", "Batch memo");
    assert.equal(await transactionNote("group:split:0", "request"), "Batch memo");
    await transactionNote("group:split:0", "request", "");
    assert.equal(await transactionNote("group:split:0", "request"), "");
    assert.equal(await transactionNote("group:split:1", "request"), "Batch memo");
    await repository.addTxToHistory(transaction("newer", { createdAt: 20 }), "group");
    await repository.addTxToHistory(transaction("older", { createdAt: 10 }), "group");
    await transactionNote("newer", "history", "First call");
    assert.equal((await repository.getTxById("older"))?.note, "Batch memo");
    assert.equal((await repository.getTxById("newer"))?.note, "First call");
    const first = await repository.getTxHistoryPage({ ownerAddress: ADDRESS_A, limit: 2 });
    assert.deepEqual(first.items.map((entry) => entry.id), ["legacy", "active"]);
    assert.equal(first.items[1].note, "Edited");
    assert.equal(first.hasMore, true);
    const second = await repository.getTxHistoryPage({
      ownerAddress: ADDRESS_A,
      cursor: first.nextCursor,
      limit: 2,
    });
    assert.deepEqual(second.items.map((entry) => entry.id), ["newer", "older"]);

    assert.deepEqual(harness.runtimeMessages.at(-1), {
      type: "txHistoryUpdated", txId: "newer", changedKeys: ["note"],
      ownerAddress: ADDRESS_A, chainId: 8453,
    });
    assert.deepEqual(harness.runtimeMessages.at(-2), {
      type: "txHistoryUpdated",
      txId: "older",
      ownerAddress: ADDRESS_A,
      chainId: 8453,
    });

    const outgoing = {
      token: ADDRESS_B, counterparty: ADDRESS_A, direction: "out" as const,
      amountWei: "10", symbol: "USDC", logoUrl: "/usdc.png",
    };
    await repository.addTxToHistory(transaction("batch", {
      status: "success", origin: "Send 2 tokens", assetChanges: {
        version: 2, blockNumber: "10", nativeDelta: "-12",
        erc20Transfers: [{ ...outgoing, direction: "in", symbol: "IGNORE" }, outgoing, outgoing],
      },
    }));
    const [batch] = (await repository.getTxHistoryPage({ ownerAddress: ADDRESS_A })).items;
    assert.deepEqual(batch.sendTokens, [{ native: true }, { symbol: "USDC", logoUrl: "/usdc.png" }]);
    assert.deepEqual(batch.assetChanges?.erc20Transfers, []);
    const selected = [{ symbol: "ABC" }, { symbol: "ETH", native: true }];
    await repository.updateTxInHistory("batch", { sendTokens: selected });
    assert.deepEqual((await repository.getTxHistoryPage({ limit: 1 })).items[0].sendTokens, selected);
    assert.deepEqual((await repository.getTxById("batch"))?.sendTokens, selected);

    const { createBackgroundSwapExecutionMessageRouter } = await import("../../src/chrome/background/swapExecutionRouter");
    await repository.addTxToHistory(transaction("approval"));
    for (const type of ["executeSwapDirect", "executeSwapBatch", "executeSwapAtomicPK", "executeSwapWithFeeToken"]) {
      const noteRequestId = "review-" + type;
      const actionId = "submitted-" + type;
      await transactionNote(noteRequestId, "request", "Gas budget");
      await repository.addTxToHistory(transaction(actionId, type === "executeSwapDirect"
        ? { bridge: { sourceChainId: 1, destinationChainId: 8453, destinationChainName: "Base" } }
        : { swapMeta: { sellTokenSymbol: "USDC", buyTokenSymbol: "ETH", sellTokenLogo: null, buyTokenLogo: null } }));
      const result = { success: true, txIds: ["approval", actionId] };
      const execute = async () => result;
      const route = createBackgroundSwapExecutionMessageRouter({
        runInternalIrreversibleOperation: run => run(),
        handleExecuteSwapDirect: execute, handleExecuteSwapBatch: execute,
        handleExecuteSwapAtomicPK: execute, handleExecuteSwapWithFeeToken: execute,
      });
      const submit = () => new Promise(resolve => route({ type, noteRequestId }, resolve));
      assert.deepEqual(await submit(), result);
      assert.equal((await repository.getTxById(actionId))?.note, "Gas budget");
      await transactionNote(actionId, "history", "Updated from Activity");
      await submit();
      assert.equal((await repository.getTxById(actionId))?.note, "Updated from Activity");
      result.txIds = ["approval"];
      await submit();
      assert.equal((await repository.getTxById("approval"))?.note, undefined);
    }

    const remote = transaction("remote", { accountType: "walletConnect" });
    await repository.addTxToHistory(remote);
    await maintenance.discardRejectedWalletTransaction(remote.id);
    assert.equal(await repository.getTxById(remote.id), null);
    await repository.addTxToHistory({ ...remote, txHash: legacy.txHash, status: "pending" });
    await maintenance.discardRejectedWalletTransaction(remote.id);
    assert.equal((await repository.getTxById(remote.id))?.txHash, legacy.txHash);
    await maintenance.discardRejectedWalletTransaction("older");
    assert.equal((await repository.getTxById("older"))?.status, "processing");

    for (const accountType of ["bankr", "privateKey", "seedPhrase", "ledger", "trezor", "gridplus", "walletConnect", "keycardShell"] as const) {
      const requestId = "cross-dapp-batch-" + accountType;
      const row = transaction(requestId + ":submission", { accountType });
      const note = "Local note for " + accountType;
      await transactionNote(requestId, "request", note);
      await repository.addTxToHistory(row, requestId);
      assert.equal("note" in row.tx, false);
      await repository.updateTxInHistory(row.id, { status: "success", txHash: legacy.txHash });
      assert.equal((await repository.getTxById(row.id))?.note, note);
      assert.equal(JSON.stringify(harness.runtimeMessages).includes(note), false);
    }
    await chrome.storage.session.clear();
    assert.equal(await transactionNote("cross-dapp-batch-ledger", "request"), "");
    assert.equal((await repository.getTxById("cross-dapp-batch-ledger:submission"))?.note, "Local note for ledger");

    await maintenance.clearTxHistoryForAddresses([ADDRESS_A]);
    assert.deepEqual(await repository.getTxHistory(), []);
    await database.resetHistoryDatabaseConnectionForTests();
  } finally {
    harness.restore();
    if (originalIndexedDb) Object.defineProperty(globalThis, "indexedDB", originalIndexedDb);
    else Reflect.deleteProperty(globalThis, "indexedDB");
    if (originalKeyRange) Object.defineProperty(globalThis, "IDBKeyRange", originalKeyRange);
    else Reflect.deleteProperty(globalThis, "IDBKeyRange");
  }
});
