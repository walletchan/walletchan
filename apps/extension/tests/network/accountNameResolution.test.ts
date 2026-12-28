import assert from "node:assert/strict";
import test from "node:test";
import { decodeFunctionData, encodeAbiParameters, encodeFunctionResult, namehash, parseAbi, type Hex } from "viem";
import { cacheIdentityNameHint, ensIdentityKey, getEnsIdentityCache, resolveIdentityLocally } from "../../src/lib/ensIdentityCache";
import { GWEI_CONTRACT, WEI_CONTRACT } from "../../src/utils/wei";
import { MEGA_NAMES_CONTRACT } from "../../src/utils/mega";

const account = "0x1111111111111111111111111111111111111111";
const other = "0x2222222222222222222222222222222222222222";
const xns = "0x6e797ba2d3103af167918e71a7e01de40d45f74b";
const abi = parseAbi([
  "function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])",
  "function reverseResolve(address) view returns (string)",
  "function getName(address) view returns (string)",
  "function getAddress(string) view returns (address)",
  "function computeId(string) view returns (uint256)",
  "function resolve(uint256) view returns (address)",
  "function ownerOf(uint256) view returns (address)",
  "function text(uint256,string) view returns (string)",
]);
const encodeName = (value: string) => encodeAbiParameters([{ type: "string" }], [value]);

test("account lookup and forced refresh publish and cache only the first verified name", async (t) => {
  const original = { chrome: globalThis.chrome, fetch: globalThis.fetch };
  t.after(() => { Object.assign(globalThis, original); });
  const networksInfo = Object.fromEntries([1, 8453, 4326].map(chainId => [
    chainId, { chainId, rpcUrl: `https://rpc.example/${chainId}` },
  ]));
  let storage = {};
  globalThis.chrome = { storage: {
    sync: { get: async () => ({ networksInfo }) },
    local: { get: async () => structuredClone(storage), set: async (value: object) => { storage = value; } },
  } } as unknown as typeof chrome;
  const records = new Map([
    [WEI_CONTRACT.toLowerCase(), "alice.wei"],
    [GWEI_CONTRACT.toLowerCase(), "alice.gwei"],
    [xns, "alice@eth"],
    [MEGA_NAMES_CONTRACT.toLowerCase(), "alice.mega"],
  ]);
  const reverse = new Map(records);
  const valid = new Set(records.values());
  let xnsReads = 0;
  let megaRequests = 0;
  let mainnetRequests = 0;
  let failWns: "computeId" | "resolve" | "zeroId" | undefined;
  const avatar = "https://avatar.example/alice.png";
  const checked: string[] = [];
  const unexpected: string[] = [];
  const execute = (target: string, data: Hex): Hex => {
    const call = decodeFunctionData({ abi, data });
    if (call.functionName === "aggregate3") return encodeFunctionResult({
      abi, functionName: "aggregate3", result: call.args[0].map(({ target, callData }) => {
        // ENS and Base have no records in this fixture.
        if (!records.has(target.toLowerCase())) return { success: false, returnData: "0x" as Hex };
        if (failWns && target.toLowerCase() === WEI_CONTRACT.toLowerCase() &&
          decodeFunctionData({ abi, data: callData }).functionName === failWns) {
          return { success: false, returnData: "0x" as Hex };
        }
        return { success: true, returnData: execute(target.toLowerCase(), callData) };
      }),
    });
    const name = reverse.get(target);
    if (call.functionName === "reverseResolve" || call.functionName === "getName") {
      if (target === xns) xnsReads++;
      assert.equal(call.args[0], account);
      return encodeName(name ?? "");
    }
    if (!name) throw Error("Unknown registry");
    if (call.functionName === "text") {
      assert.equal(call.args[0], namehashId(name));
      return encodeName(avatar);
    }
    if (call.functionName === "computeId") {
      const id = failWns === "zeroId" && name === "alice.wei" ? 0n : namehashId(call.args[0]);
      return encodeAbiParameters([{ type: "uint256" }], [id]);
    }
    if (call.functionName === "getAddress") {
      assert.equal(target, xns);
      assert.equal(call.args[0], name);
    } else assert.equal(call.args[0], namehashId(name));
    checked.push(name);
    return encodeAbiParameters([{ type: "address" }], [valid.has(name) ? account : other]);
  };
  function namehashId(name: string) { return BigInt(namehash(name)); }
  globalThis.fetch = async (url, init) => {
    const { id, method, params } = JSON.parse(String(init?.body));
    if (!Object.values(networksInfo).some(network => network.rpcUrl === String(url)) || method !== "eth_call") {
      unexpected.push(String(url));
    }
    const target = params[0].to.toLowerCase();
    if (String(url) === networksInfo[1].rpcUrl) mainnetRequests++;
    if (String(url) === networksInfo[4326].rpcUrl) megaRequests++;
    if (target === xns && String(url) !== networksInfo[1].rpcUrl) unexpected.push(String(url));
    const result = execute(target, params[0].data);
    return Response.json({ jsonrpc: "2.0", id, result });
  };

  async function check(expected: string | null, order: string[], expectedMainnetRequests: number) {
    storage = {};
    for (const force of [false, true]) {
      checked.length = 0;
      megaRequests = 0;
      mainnetRequests = 0;
      const shown: (string | null)[] = [];
      const result = await resolveIdentityLocally(account, 1, { force, onName: value => shown.push(value.name) });
      assert.deepEqual(checked, order);
      assert.equal(mainnetRequests, expectedMainnetRequests, "one reverse batch, then only necessary forward and avatar requests");
      if (expected && !expected.endsWith(".mega")) {
        assert.equal(megaRequests, 0, `a verified ${expected} should skip MegaETH entirely`);
      }
      assert.deepEqual(shown, [expected]);
      assert.equal(result.name, expected);
      assert.equal((await getEnsIdentityCache())[ensIdentityKey(account)].name, expected);
      assert.equal(result.avatar, expected === "alice.gwei" || expected === "alice.mega" ? avatar : null);
    }
  }
  for (const registry of [WEI_CONTRACT, GWEI_CONTRACT]) {
    const key = registry.toLowerCase();
    const name = records.get(key)!;
    reverse.clear();
    reverse.set(key, name);
    await check(name, [name], name === "alice.gwei" ? 4 : 3);
  }
  for (const [key, name] of records) reverse.set(key, name);
  const all = ["alice@eth", "alice.wei", "alice.gwei"];
  await check("alice.wei", all, 3);
  for (failWns of ["computeId", "resolve", "zeroId"] as const) {
    await check("alice.gwei", ["alice@eth", "alice.gwei"], 4);
  }
  failWns = undefined;
  storage = {};
  mainnetRequests = 0;
  await assert.rejects(resolveIdentityLocally(account, 1, {}, () => mainnetRequests < 2), /cancelled/);
  assert.equal(mainnetRequests, 2, "closing the picker during ID lookup skips the second batch");
  assert.equal(megaRequests, 0);
  assert.deepEqual(await getEnsIdentityCache(), {});
  valid.delete("alice.wei");
  await check("alice.gwei", all, 4);
  await cacheIdentityNameHint(account, "alice.mega");
  assert.equal((await resolveIdentityLocally(account, 1, { force: true })).name, "alice.gwei",
    "a manual refresh ignores partial contact hints");
  valid.delete("alice.gwei");
  await check("alice@eth", all, 3);
  reverse.delete(WEI_CONTRACT.toLowerCase());
  reverse.delete(GWEI_CONTRACT.toLowerCase());
  await check("alice@eth", ["alice@eth"], 2);
  const reads = xnsReads;
  assert.ok(reads > 0);
  assert.equal((await resolveIdentityLocally(account, 0)).name, "alice.mega");
  assert.equal(xnsReads, reads, "an explicit ENS default record lookup must not request an XNS profile");
  valid.delete("alice@eth");
  await check("alice.mega", ["alice@eth", "alice.mega"], 2);
  reverse.set(xns, "alice.eth@base");
  await check("alice.mega", ["alice.mega"], 1);
  valid.clear();
  await check(null, ["alice.mega"], 1);
  reverse.clear();
  await check(null, [], 1);
  assert.equal(megaRequests, 1, "a complete miss checks MegaNames once");
  assert.deepEqual(unexpected, []);
});
