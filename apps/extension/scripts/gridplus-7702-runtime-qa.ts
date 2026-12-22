/** Disposable EVM acceptance with a synthetic device. Never connects to a real wallet or relay. */
import assert from "node:assert/strict";
import { compileGridPlusFixtures } from "./gridplus-fixtures";
import { spawn } from "node:child_process";
import { createServer as createTcpServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { createPublicClient, defineChain, http, encodeFunctionData, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { encodeBatchCalls, omitOuterValueForEip7702 } from "../src/chrome/batch/batchTxEncoding";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const listener = createTcpServer();
await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
const port = (listener.address() as { port: number }).port;
await new Promise<void>((resolve) => listener.close(() => resolve()));
const rpc = `http://127.0.0.1:${port}`;
const anvil = spawn("anvil", ["--host", "127.0.0.1", "--port", String(port), "--chain-id", "31337", "--hardfork", "prague", "--silent"], { stdio: ["ignore", "pipe", "pipe"] });
let startupError: Error | undefined;
anvil.on("error", (error) => { startupError = error; });
const chain = defineChain({ id: 31337, name: "Disposable GridPlus QA", nativeCurrency: { name: "Test Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
const client = createPublicClient({ chain, transport: http(rpc, { retryCount: 0 }) });
const account = privateKeyToAccount(`0x${"01".repeat(32)}`);
const delegate = "0x1111111111111111111111111111111111111111";
const hooks = { tokenAbi: [] as unknown[], account, encodings: [] as number[], rpc };
Object.assign(globalThis, { __gridPlus7702Qa: hooks });
const server = await createServer({ root, configFile: false, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": path.join(root, "src") } }, plugins: [{
    name: "synthetic-gridplus-device-only",
    enforce: "pre",
    resolveId(source, importer) {
      if (importer?.endsWith("/chrome/gridplus/deviceReview.ts") && source.endsWith("/decoder/fetchAbi")) return "\0qa-abi";
      if (!importer?.split("?", 1)[0].endsWith("/chrome/gridplus/signing.ts")) return null;
      return ({ "./client": "\0qa-device", "./sdk": "\0qa-sdk", "../../lib/chains": "\0qa-chain" } as Record<string, string>)[source] ?? null;
    },
    load(id) {
      if (id === "\0qa-abi") return `export const fetchContractAbi = async () => ({ abi: globalThis.__gridPlus7702Qa.tokenAbi });`;
      if (id === "\0qa-chain") return `export const getStoredResolvedChainById = async (chainId) => {
        if (chainId !== 31337) throw new Error("Only disposable chain 31337 is permitted");
        return { rpcUrl: globalThis.__gridPlus7702Qa.rpc, isCustom: true, name: "Disposable GridPlus QA", nativeCurrency: { name: "Test Ether", symbol: "ETH", decimals: 18 } };
      };`;
      if (id === "\0qa-sdk") return "export const gridPlusSdk = { signing: { CURVES: { SECP256K1: 0 }, HASHES: { KECCAK256: 1 }, ENCODINGS: { EVM: 4, EIP7702_AUTH: 6, EIP7702_AUTH_LIST: 7 } } };";
      if (id === "\0qa-device") return `import { keccak256, parseSignature } from "viem";
        export const withGridPlusClient = async (_input, work) => work({
          request: async (method, { data }) => method === "checkDecoder" && data.decoderAbi.name === "execute" && !data.nested,
          getFwVersion: () => ({ major: 0, minor: 18, fix: 9 }),
          sign: async ({ data }) => {
            const state = globalThis.__gridPlus7702Qa;
            state.encodings.push(data.encodingType);
            return { sig: parseSignature(await state.account.sign({ hash: keccak256(data.payload) })) };
          }
        }, async () => {}, () => {});`;
      return null;
    },
  }] });

try {
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (startupError || anvil.exitCode !== null) throw startupError ?? new Error("Disposable Anvil exited");
    try { ready = await client.getChainId() === 31337; if (ready) break; } catch { /* startup */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, "Disposable Anvil must start");
  await client.request({ method: "anvil_setBalance" as never, params: [account.address, "0x56bc75e2d63100000"] as never });
  const token = "0x2222222222222222222222222222222222222222";
  const recipient = "0x3333333333333333333333333333333333333333";
  const fixtures = await compileGridPlusFixtures();
  const abi = fixtures.Token.abi;
  hooks.tokenAbi = [...abi];
  for (const [target, fixture] of [[delegate, fixtures.Atomic], [token, fixtures.Token]] as const) {
    await client.request({ method: "anvil_setCode" as never, params: [target, fixture.code] as never });
  }
  const module = await server.ssrLoadModule("/src/chrome/gridplus/signing.ts");
  const deviceAccount = { id: "synthetic", type: "gridplus", address: account.address, hdPath: "m/44'/60'/0'/0/0" };
  const send = async (data: Hex, target?: Hex, expected = "success") => {
    const nonce = await client.getTransactionCount({ address: account.address });
    const authorization = target === undefined ? undefined : await module.signGridPlusAuthorization({ opId: "qa-authorization", account: deviceAccount,
      authorization: { contractAddress: target, chainId: 31337, nonce: nonce + 1 } });
    const result = await module.signAndBroadcastGridPlusTransaction({ opId: "qa-transaction", account: deviceAccount,
      tx: { from: account.address, to: account.address, chainId: 31337, data, value: "0x0", nonce, gas: "500000",
        ...(authorization ? { type: "eip7702", authorizationList: [authorization] } : {}) } });
    const receipt = await client.waitForTransactionReceipt({ hash: result.txHash });
    assert.equal(receipt.status, expected);
    return result.txHash as Hex;
  };
  const setHash = await send("0x", delegate);
  assert.equal((await client.getCode({ address: account.address }))?.toLowerCase(), `0xef0100${delegate.slice(2)}`);
  const call = (functionName: string, ...args: unknown[]): import("../src/chrome/erc5792Types").ERC5792Call => ({
    to: token, value: "0x0", data: encodeFunctionData({ abi, functionName, args }),
  });
  const batch = (amount: bigint) => omitOuterValueForEip7702(encodeBatchCalls([
    { to: recipient, value: "0x1", data: "0x" },
    call("approve", recipient, amount),
    call("mint"), // The first transfer must execute after mint.
    { to: recipient, value: "0x2", data: "0x" },
    call("transfer", recipient, amount),
  ], account.address));
  const balances = async () => Promise.all([
    client.getBalance({ address: recipient }),
    client.readContract({ address: token, abi, functionName: "balanceOf", args: [account.address] }),
    client.readContract({ address: token, abi, functionName: "balanceOf", args: [recipient] }),
    client.readContract({ address: token, abi, functionName: "allowance", args: [account.address, recipient] }),
  ]);
  const initial = batch(37n);
  assert.equal(initial.value, "0x0");
  const batchHash = await send(initial.data as Hex);
  assert.equal((await client.getTransaction({ hash: batchHash })).value, 0n);
  assert.deepEqual(await balances(), [3n, 63n, 37n, 37n]);
  // The final call exceeds the balance after mint. Earlier writes and ETH must revert.
  const revertedHash = await send(batch(164n).data as Hex, undefined, "reverted");
  assert.deepEqual(await balances(), [3n, 63n, 37n, 37n]);
  const revokeHash = await send("0x", `0x${"00".repeat(20)}`);
  assert.ok([undefined, "0x"].includes(await client.getCode({ address: account.address })));
  assert.deepEqual(hooks.encodings, [6, 7, 4, 4, 6, 7]);
  console.log(JSON.stringify({ success: true, chainId: 31337, syntheticDevice: true, innerCallExecutionTested: true, revertedHash,
    setHash, batchHash, revokeHash, encodings: hooks.encodings }));
} finally {
  await server.close();
  anvil.kill("SIGTERM");
  delete (globalThis as Record<string, unknown>).__gridPlus7702Qa;
}
