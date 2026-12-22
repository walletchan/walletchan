import assert from "node:assert/strict";
import test from "node:test";
import { encodeFunctionData, erc20Abi, zeroAddress, type Address } from "viem";
import { parseClaimAmount } from "../../src/components/Rescue/useClaimAmount";
import { checkedCalls, checkedMinimums, transferReceipt } from "../../src/chrome/rescue/callPolicy";
import { requestTarget } from "../../src/chrome/rescue/sponsoredTypes";
import { contracts } from "../../src/chrome/rescue/contracts";

const address = (n: number) => ("0x" + String(n).repeat(40)) as Address;
const from = address(1),
  payer = address(2),
  recipient = address(3),
  token = address(4);
const call = { to: token, data: "0x12345678", value: "0x00" };
test("sponsored commands accept only exact bounded non-recursive calls", () => {
  assert.deepEqual(checkedCalls([call], from, payer), [{ ...call, value: 0n }]);
  for (const to of [null, "", zeroAddress, from, payer, ...Object.values(contracts)])
    assert.throws(() => checkedCalls([{ ...call, to }], from, payer));
  for (const data of ["0x0", "0xxy", "0x" + "ff".repeat(100000)])
    assert.throws(() => checkedCalls([{ ...call, data }], from, payer));
  for (const value of ["-1", "1.1", String(2n ** 256n)])
    assert.throws(() => checkedCalls([{ ...call, value }], from, payer));
  assert.throws(() => checkedCalls(Array(33).fill(call), from, payer));
  assert.throws(() => checkedCalls([], from, payer));
});
test("wallet sends enforce exact recipient and raw amount while general contract calls carry no invented output", () => {
  const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, 23n] });
  const [send, erc20, unknown] = checkedCalls([{ to: payer, value: "30" }, { to: token, data }, call], from, payer);
  assert.deepEqual(transferReceipt(send), {
    recipient: payer,
    assets: [{ kind: "native", token: zeroAddress, id: "0", amount: "30" }],
  });
  assert.deepEqual(transferReceipt(erc20), { recipient, assets: [{ kind: "erc20", token, id: "0", amount: "23" }] });
  assert.equal(transferReceipt(unknown), undefined);
  for (const amount of ["0", "0x2", "1.5", String(2n ** 256n)])
    assert.throws(() => checkedMinimums([{ kind: "erc20", token, amount, id: "0" }], []));
  assert.throws(() => checkedMinimums([{ kind: "erc20", token, amount: "2", id: "0" }], [token]));
});
test("changing the request after display invalidates the sponsored binding", () => {
  const pending = {
    id: "a",
    accountId: "s",
    origin: "https://example.test",
    favicon: null,
    timestamp: 1,
    chainName: "Ethereum",
    tx: { ...call, from, chainId: 1 },
  };
  const target = requestTarget(pending);
  assert.deepEqual(requestTarget(structuredClone(pending)), target);
  for (const changed of [
    { accountId: "p" },
    { origin: "https://other.test" },
    { tx: { ...pending.tx, data: "0x" } },
    { tx: { ...pending.tx, chainId: 56 } },
  ])
    assert.notEqual(requestTarget({ ...pending, ...changed }).fingerprint, target.fingerprint);
});

test("claims cannot silently round excess precision or exceed the token range", () => {
  assert.equal(parseClaimAmount("1.125", 6), "1125000");
  assert.equal(parseClaimAmount("1.125", 2), null);
  assert.equal(parseClaimAmount("0", 18), null);
  assert.equal(parseClaimAmount("1e9", 18), null);
  assert.equal(parseClaimAmount("100", 0), "100");
  assert.equal(parseClaimAmount(String(2n ** 256n), 0), null);
});
