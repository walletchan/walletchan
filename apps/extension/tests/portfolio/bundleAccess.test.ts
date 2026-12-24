import assert from "node:assert/strict";
import test from "node:test";
import { feeTiers } from "@walletchan/shared/feeTiers";
import { bundleRanks, legendIndex } from "../../src/chrome/staking/bundleAccess";
import type { Account } from "../../src/chrome/types";

const first = "0x" + "a".repeat(40);
const second = "0x" + "b".repeat(40);
const legend = feeTiers[legendIndex].minimum;
const account = (type: Account["type"], address = first) =>
  ({ type, address, id: type + address, chainId: 8453 } as Account);
const unexpected = async (): Promise<never> => assert.fail("unexpected read");

test("external, impersonated, remote and off-bundle accounts cause no RPC reads", async () => {
  for (const type of ["walletConnect", "impersonator", "bankr"] as const) {
    const result = await bundleRanks([first], [account(type), account("privateKey", second)], unexpected, unexpected);
    assert.deepEqual(result, { eligible: [], ranks: {} });
  }
  assert.deepEqual(await bundleRanks([first], [], unexpected, unexpected), { eligible: [], ranks: {} });
});

test("local, hardware and deployed Base Bunker accounts qualify at exactly Legend", async () => {
  for (const type of ["privateKey", "seedPhrase", "trezor", "ledger", "keycardShell", "gridplus", "safeBunker"] as const) {
    const signer = account(type);
    const result = await bundleRanks([first], [account("impersonator"), signer], unexpected, async address => {
      assert.equal(address, first);
      return legend;
    });
    assert.deepEqual(result, { eligible: [signer.id], ranks: { [first]: legendIndex } });
  }
  for (const extra of [{ deploymentPending: true }, { chainId: 1 }]) {
    await bundleRanks([first], [{ ...account("safeBunker"), ...extra } as Account], unexpected, unexpected);
  }
});

test("never pools shares, and a verified higher rank wins over a partial failure", async () => {
  const check = (balances: (bigint | null)[]) => bundleRanks([first, second],
    [account("ledger"), account("seedPhrase", second)], unexpected, async address => {
      const value = balances[address === first ? 0 : 1];
      if (value === null) throw Error("offline");
      return value;
    });
  assert.deepEqual((await check([legend - 1n, legend - 1n])).ranks, {});
  assert.deepEqual((await check([null, feeTiers[3].minimum])).ranks, { [second]: 3 });
  await assert.rejects(check([null, 0n]), /verify bundle tier/);
});

test("Safe needs a live eligible owner, but only the Safe's own shares count", async () => {
  const safe = account("safe");
  const accounts = [safe, account("ledger", second)];
  await bundleRanks([first], [safe, account("walletConnect", second)], unexpected, unexpected);
  await bundleRanks([first], accounts, async () => [first], unexpected);
  await assert.rejects(bundleRanks([first], accounts, async () => { throw Error("offline"); }, unexpected));
  const result = await bundleRanks([first], accounts, async () => [second], async address => {
    assert.equal(address, first);
    return legend;
  });
  assert.deepEqual(result.ranks, { [first]: legendIndex });
});

test("overview stops at the first qualifying signer before disclosing more addresses or verifying Safes", async () => {
  const third = "0x" + "c".repeat(40);
  const accounts = [account("safe", third), account("ledger"), account("seedPhrase", second)];
  const result = await bundleRanks([first, second, third], accounts, unexpected, async address => {
    assert.equal(address, first);
    return legend;
  });
  assert.deepEqual(result.ranks, { [first]: legendIndex });
  const editor = await bundleRanks([first, second], accounts, unexpected, async () => legend, true);
  assert.deepEqual(editor.ranks, { [first]: legendIndex, [second]: legendIndex });
});
