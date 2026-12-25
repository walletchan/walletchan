import assert from "node:assert/strict";
import test from "node:test";
import { readTankUsdc } from "../../src/chrome/gasTank/balance";

test("Base balance reviews use one authorized balanceOf call and execution verifies the network", async t => {
  const original = globalThis.fetch, browser = globalThis.chrome;
  t.after(() => { globalThis.fetch = original; globalThis.chrome = browser; });
  let rpcUrl = "https://base.example";
  const owner = "0xa7be5d390c714637AF25C0b1A819bBc0384f1D29";
  let hidden = true, network = "0x1", authorized = false;
  globalThis.chrome = { storage: { sync: { get: async () => ({
    networksInfo: { Base: { chainId: 8453, rpcUrl, hidden } },
  }) } } } as unknown as typeof chrome;
  const methods: string[] = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(new URL(String(url)).origin, rpcUrl);
    const { id, method, params } = JSON.parse(String(init?.body));
    methods.push(method);
    if (method === "eth_chainId") return Response.json({ jsonrpc: "2.0", id, result: network });
    assert.equal(method, "eth_call");
    assert.equal(params[0].to.toLowerCase(), "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913");
    assert.equal(params[0].data, "0x70a08231" + owner.toLowerCase().slice(2).padStart(64, "0"));
    return Response.json({ jsonrpc: "2.0", id, result: "0x" + (24820000).toString(16).padStart(64, "0") });
  };
  const read = () => readTankUsdc(owner, async () => { if (!authorized) throw new Error("Locked"); });
  await assert.rejects(read(), /Unexpected network/);
  network = "0x2105";
  await assert.rejects(read(), /Locked/);
  authorized = true;
  assert.equal(await read(), 24820000n);
  assert.deepEqual(methods, ["eth_chainId", "eth_chainId", "eth_chainId", "eth_call"]);
  const tank = { address: owner, epoch: "open", accountId: "a", group: "seed", index: 0 } as const;
  const recheck = async () => {};
  const display = () => readTankUsdc(owner, recheck, { tank, kind: "display" });
  const picker = () => readTankUsdc(owner, recheck, { tank, kind: "picker" });
  const quote = () => readTankUsdc(owner, recheck, { tank, kind: "quote" });
  methods.length = 0;
  await assert.rejects(readTankUsdc(owner, async () => { throw Error("Locked"); }, { tank, kind: "display" }), /Locked/);
  assert.deepEqual(methods, [], "authorization precedes the balance lookup");
  await display();
  assert.deepEqual(methods, ["eth_call"]);
  methods.length = 0;
  assert.deepEqual(await Promise.all([picker(), quote()]), [24820000n, 24820000n]);
  assert.deepEqual(methods, [], "both review paths reuse the home balance");
  await display();
  assert.deepEqual(methods, ["eth_call"], "explicit refresh stays fresh");
  rpcUrl = "https://other-base.example";
  methods.length = 0;
  await picker();
  assert.deepEqual(methods, ["eth_call"], "a changed RPC forces a new read");
  await display();
  methods.length = 0;
  await readTankUsdc(owner, recheck);
  assert.deepEqual(methods, ["eth_chainId", "eth_call"], "execution bypasses display reads");
  methods.length = 0;
  await picker();
  assert.deepEqual(methods, ["eth_call"], "confirmation invalidates cached funds");
  for (const first of ["picker", "quote"] as const) {
    methods.length = 0;
    const other = first === "picker" ? "quote" : "picker";
    const pair = { ...tank, epoch: first };
    await Promise.all([
      readTankUsdc(owner, recheck, { tank: pair, kind: first }),
      readTankUsdc(owner, recheck, { tank: pair, kind: other }),
    ]);
    assert.deepEqual(methods, ["eth_call"], first);
  }
  for (const change of [{ epoch: "new" }, { group: "other" }, { accountId: "b" }]) {
    await display();
    methods.length = 0;
    await readTankUsdc(owner, recheck, { tank: { ...tank, ...change }, kind: "quote" });
    assert.deepEqual(methods, ["eth_call"]);
  }
  let clock = Date.now();
  t.mock.method(Date, "now", () => clock);
  await display();
  methods.length = 0;
  clock += 14999;
  await picker();
  assert.deepEqual(methods, []);
  clock++;
  await quote();
  assert.deepEqual(methods, ["eth_call"], "reuse never extends the home timestamp");
});
