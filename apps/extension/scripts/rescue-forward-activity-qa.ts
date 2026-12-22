// Offline receipt fixture for the disposable provider harness.
import { expect, type Page, type Worker } from "@playwright/test";
import { encodeAbiParameters, keccak256, pad, parseTransaction, toEventSelector, toHex, type Hex } from "viem";
import { encodeBatchCalls } from "../src/chrome/batch/batchTxEncoding";

export async function checkForwardActivity(
  popup: Page, worker: Worker, source: string, payer: string, recipient: string, batch: boolean,
) {
  const context = popup.context();
  const home = new URL("/index.html", popup.url()).href;
  // Forwarded ERC-20 and ERC-1155 balances start at zero on the destination.
  await worker.evaluate(() => {
    const rpc = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const { id, method, params } = JSON.parse(String(init?.body || "{}"));
      if (method === "eth_call" && /^0x(70a08231|00fdd58e)/.test(params[0].data))
        return Response.json({ id, jsonrpc: "2.0", result: "0x" + "0".repeat(64) });
      return rpc(url, init);
    };
  });
  await popup.getByRole("button", { name: "Sign privately" }).click();
  const raw = await Promise.race([
    worker.evaluate(() => (globalThis as any).simulated as Promise<`0x04${string}`>),
    new Promise<never>((_, reject) => setTimeout(() => reject(Error("Worker did not simulate")), 12000).unref()),
  ]);
  const { to, data: input } = parseTransaction(raw);
  const hash = keccak256(raw);
  const blockHash = "0x" + "12".repeat(32);
  const logs = [];
  const topic = toEventSelector("Transfer(address,address,uint256)");
  const target = "0x" + "4".repeat(40);
  for (const [from, dest] of [[target, source], [source, recipient]]) {
    const addresses = [pad(from as Hex), pad(dest as Hex)];
    logs.push({ address: "0x" + "a".repeat(40), topics: [topic, ...addresses], data: pad(toHex(201234567n)) });
    if (!batch) continue;
    for (const id of [0, 2]) logs.push({
      address: "0x" + "b".repeat(40), topics: [topic, ...addresses, pad(toHex(id))], data: "0x",
    });
    logs.push({
      address: "0x" + "c".repeat(40),
      topics: [toEventSelector("TransferSingle(address,address,address,uint256,uint256)"), pad(source as Hex), ...addresses],
      data: encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [7n, 4n]),
    });
  }
  const mined = { from: payer, to, blockHash, blockNumber: "0x101", transactionIndex: "0x0", type: "0x4" };
  const responses = {
    eth_getTransactionByHash: { ...mined, hash, input, value: "0x0", gas: "0x300000", nonce: "0x0" },
    eth_getTransactionReceipt: {
      ...mined, status: "0x1", transactionHash: hash, gasUsed: "0x30000", cumulativeGasUsed: "0x30000",
      effectiveGasPrice: "0x3b9aca00", logs: logs.map((log, i) => ({ ...log, logIndex: toHex(i), transactionHash: hash })),
    },
    eth_blockNumber: "0x103",
    eth_getBlockByNumber: { number: "0x101", hash: blockHash, transactions: [] },
  };
  await worker.evaluate(({ hash, responses }) => {
    const rpc = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const { id, method } = JSON.parse(String(init?.body || "{}"));
      const result = responses[method as keyof typeof responses];
      return result ? Response.json({ id, jsonrpc: "2.0", result }) : rpc(url, init);
    };
    (globalThis as any).respond(hash);
  }, { hash, responses });
  const activity = await context.newPage();
  await activity.setViewportSize({ width: 360, height: 650 });
  await activity.goto(home);
  const matching = () => activity.evaluate(async ({ ownerAddress, hash }) => {
    const { items } = await chrome.runtime.sendMessage({ type: "getTxHistoryPage", ownerAddress });
    return items.filter((row: { txHash?: string }) => row.txHash === hash);
  }, { ownerAddress: source, hash });
  await expect.poll(async () => (await matching())[0]?.status, { timeout: 15000 }).toBe("success");
  const rows = await matching();
  expect(rows).toHaveLength(1);
  const [row] = rows;
  expect(row.sponsoredMeta.payer.toLowerCase()).toBe(payer.toLowerCase());
  expect(row.sponsoredMeta.forwarding.recipient).toBe(recipient);
  expect(row.sponsoredMeta.forwarding.assets).toHaveLength(batch ? 5 : 1);
  expect(row.tx.data).toBeUndefined();
  const recovered = await activity.evaluate(txId =>
    chrome.runtime.sendMessage({ type: "getTransactionCalldata", txId }), row.id);
  const calls = ["0x12345678", "0xabcdef01"].map(data => ({ to: target as Hex, data: data as Hex, value: "0x0" } as const));
  expect(recovered).toEqual({ success: true, data: batch ? encodeBatchCalls(calls, source).data : calls[0].data });
  await activity.getByText("Activity", { exact: true }).click();
  const open = activity.getByRole("button", { name: /Open transaction details for .*Forwarded/ });
  await expect(open).toBeVisible();
  await open.scrollIntoViewIfNeeded();
  const prefix = process.env.WALLETCHAN_RESCUE_SCREENSHOT;
  if (prefix) await activity.screenshot({ path: prefix + "-list.png" });
  await open.click();
  await expect(activity.getByText("Forwarded tokens", { exact: true })).toBeVisible();
  await expect(activity.getByText("Gas payer", { exact: true })).toBeVisible();
  await expect(activity.getByText("Recipient", { exact: true })).toBeVisible();
  await expect(activity.getByText("Speed up", { exact: true })).toHaveCount(0);
  await expect(activity.getByText("Other transfers", { exact: true })).toBeVisible();
  await expect(activity.getByText("receive", { exact: true })).toBeVisible();
  await expect(activity.getByText("send", { exact: true })).toHaveCount(0);
  if (batch) {
    await expect(activity.getByText("0.123456", { exact: true })).toHaveAttribute("title", "0.123456789123456789");
    await expect(activity.getByText("×4", { exact: true })).toBeVisible();
  }
  if (prefix) await activity.screenshot({ path: prefix + "-details.png" });
  console.log("Verified confirmed forwarding, original calldata and single Activity entry");
}
