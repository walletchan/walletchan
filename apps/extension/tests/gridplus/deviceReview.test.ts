import assert from "node:assert/strict";
import test from "node:test";
import { encodeFunctionData, parseAbi, zeroAddress } from "viem";
import { reviewDeviceCall, type DeviceReview } from "../../src/chrome/gridplus/deviceReview";

const abi = parseAbi(["function approve(address spender,uint256 amount)"])[0];
const tx: DeviceReview = { chainId: 1, from: zeroAddress, to: "0x1111111111111111111111111111111111111111",
  data: encodeFunctionData({ abi: [abi], functionName: "approve", args: [zeroAddress, 8n] }), value: "0", nonce: 2 };
const guard = async () => {};

test("proxy or ABI drift before device approval or before broadcast requires fresh review", async () => {
  let result = { abi, implementation: "first" };
  const resolve = async () => result;
  const reviewed = await reviewDeviceCall(tx, true, guard, resolve);
  result = { abi, implementation: "second" };
  await assert.rejects(reviewed.recheck(), /changed/);
  await assert.rejects(reviewDeviceCall(tx, true, guard, resolve, async () => {
    result = { ...result, abi: { ...abi, name: "changed" } as any };
  }), /changed/);
});

test("multicalls retain preflight and opaque children use only the outer decoder", async () => {
  const { resolveDeviceDecoder } = await import("../../src/chrome/gridplus/deviceReview");
  const multi = parseAbi(["function multicall(bytes[] calls)"])[0];
  const wrap = (data: DeviceReview["data"]) =>
    encodeFunctionData({ abi: [multi], functionName: "multicall", args: [[data]] });
  const resolve = (input: DeviceReview, canNest: boolean) =>
    resolveDeviceDecoder(input, canNest, async () => ({ abi: [multi, abi], implementation: undefined }));
  const nested = { ...tx, data: wrap(wrap(tx.data)) };
  let checked = 0;
  const result = await reviewDeviceCall(nested, true, guard, resolve, async () => { checked++; });
  assert.equal(checked, 1);
  assert.equal(result.nested?.calls[0].nested?.calls[0].abi.name, "approve");
  assert.equal(result.allowRawCalldata, false);
  await assert.rejects(reviewDeviceCall(nested, true, guard, resolve, async () => {
    throw new Error("decoder rejected");
  }), /decoder rejected/);
  const partial = await reviewDeviceCall({ ...tx, data: wrap("0xdeadbeef") }, true, guard, resolve);
  assert.equal(partial.decoderAbi?.name, "multicall");
  assert.equal(partial.nested, undefined);
  assert.equal(partial.allowRawCalldata, false);
  const deployment = await reviewDeviceCall({ ...tx, to: null }, true, guard, resolve);
  assert.equal(deployment.allowRawCalldata, true);
  assert.equal(deployment.decoderAbi, undefined);
});

test("each transaction field is pinned and session changes invalidate signing", async () => {
  for (const key of ["chainId", "from", "to", "data", "value", "nonce", "delegate"]) {
    const changed = { ...tx };
    const review = await reviewDeviceCall(changed, false, guard, async () => undefined);
    Object.assign(changed, { [key]: "changed" });
    await assert.rejects(review.recheck(), /changed/);
  }
  let locked = false;
  const review = await reviewDeviceCall(tx, true, async () => {
    if (locked) throw new Error("locked");
  }, async () => undefined);
  locked = true;
  await assert.rejects(review.recheck(), /locked/);
});

test("ERC-7821 binds every target, value and nested argument while device bytes remain opaque", async () => {
  const { encodeBatchCalls } = await import("../../src/chrome/batch/batchTxEncoding");
  const { resolveDeviceDecoder } = await import("../../src/chrome/gridplus/deviceReview");
  const multi = parseAbi(["function multicall(bytes[] calls)"])[0];
  const wrap = (data: DeviceReview["data"]) => encodeFunctionData({ abi: [multi], functionName: "multicall", args: [[data]] });
  const target = "0x1111111111111111111111111111111111111111";
  const calls = [{ to: target, value: "0x5", data: "0x" }, { to: target, data: wrap(wrap(tx.data)) },
    { to: target, data: "0xdeadbeef" }] as const;
  const data = encodeBatchCalls([...calls], tx.from).data as DeviceReview["data"];
  const batch = { ...tx, to: zeroAddress, data };
  let implementation = "one";
  const lookup = async () => ({ abi: [abi, multi], implementation });
  const resolve = (input: DeviceReview) => resolveDeviceDecoder(input, true, lookup);
  const shown = await resolve(batch);
  assert.deepEqual(shown?.batch?.map(c => [c.target, c.value, c.data]), calls.map((c, i) => [target, i ? "0" : "5", c.data]));
  assert.equal(shown?.batch?.[1].decoded?.nested?.calls[0].nested?.calls[0].abi.name, "approve");
  assert.equal(shown?.batch?.[2].decoded, undefined);
  assert.equal(await resolve({ ...batch, value: "1" }), undefined);
  assert.equal(await resolve({ ...batch, data: `${data}00` }), undefined);
  const reviewed = await reviewDeviceCall(batch, true, guard, resolve);
  assert.equal(reviewed.decoderAbi?.name, "execute");
  assert.equal(reviewed.nested, undefined);
  implementation = "two";
  await assert.rejects(reviewed.recheck(), /changed/);
});
