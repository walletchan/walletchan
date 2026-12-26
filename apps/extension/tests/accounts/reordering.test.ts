import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import assert from "node:assert/strict";
import test from "node:test";

test("account reordering persists only exact permutations", async (t) => {
  const harness = createChromeStorageHarness();
  const { local } = harness.stores;

  try {
    const {
      addImpersonatorAccount,
      addPrivateKeyAccount,
      addSeedPhraseAccount,
      reorderAccounts,
    } = await import("../../src/chrome/accountStorage");
    const accounts = [
      {
        id: "bankr",
        type: "bankr",
        address: `0x${"11".repeat(20)}`,
        displayName: "Bankr",
        createdAt: 1,
      },
      {
        id: "private-key",
        type: "privateKey",
        address: `0x${"22".repeat(20)}`,
        displayName: "Private key",
        createdAt: 2,
      },
      {
        id: "seed-phrase",
        type: "seedPhrase",
        address: `0x${"33".repeat(20)}`,
        displayName: "Seed phrase",
        createdAt: 3,
        seedGroupId: "seed-group",
        derivationIndex: 0,
      },
      {
        id: "ledger",
        type: "ledger",
        address: `0x${"44".repeat(20)}`,
        displayName: "Ledger",
        createdAt: 4,
        deviceId: `0x${"55".repeat(20)}`,
        hdPath: "m/44'/60'/0'/0/0",
        hdIndex: 0,
      },
      {
        id: "view-only",
        type: "impersonator",
        address: `0x${"66".repeat(20)}`,
        displayName: "View only",
        createdAt: 5,
      },
    ];

    const reset = () => {
      local.accounts = structuredClone(accounts);
    };

    await t.test("supports every wallet type and preserves metadata", async () => {
      reset();
      const reordered = await reorderAccounts([
        "ledger",
        "seed-phrase",
        "bankr",
        "private-key",
        "view-only",
      ]);

      assert.deepEqual(
        reordered.map(({ id }) => id),
        ["ledger", "seed-phrase", "bankr", "private-key", "view-only"],
      );
      assert.deepEqual(local.accounts, reordered);
      assert.deepEqual(reordered[0], accounts[3]);
    });

    await t.test("rejects missing, duplicate, unknown, and malformed IDs", async () => {
      for (const invalidOrder of [
        ["bankr", "private-key", "seed-phrase", "ledger"],
        ["bankr", "bankr", "seed-phrase", "ledger", "view-only"],
        ["bankr", "private-key", "seed-phrase", "ledger", "unknown"],
        "bankr,private-key,seed-phrase,ledger,view-only",
      ]) {
        reset();
        await assert.rejects(reorderAccounts(invalidOrder), /account order/i);
        assert.deepEqual(local.accounts, accounts);
      }
    });

    await t.test("rejects malformed addresses and seed metadata at storage boundary", async () => {
      for (const add of [
        () => addImpersonatorAccount("not-an-address"),
        () => addPrivateKeyAccount(`0x${"11".repeat(19)}`),
        () =>
          addSeedPhraseAccount(
            `0x${"44".repeat(20)}`,
            "",
            -1,
          ),
      ]) {
        reset();
        await assert.rejects(add);
        assert.deepEqual(local.accounts, accounts);
      }
    });
  } finally {
    harness.restore();
  }
});
