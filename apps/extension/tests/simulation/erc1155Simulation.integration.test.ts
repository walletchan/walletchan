import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  createPublicClient,
  encodeFunctionData,
  encodeDeployData,
  getContractAddress,
  zeroAddress,
  http,
  type Address,
  type Hex,
  type Abi,
} from "viem";

// Opt-in: compiles local fixtures and uses an isolated Anvil, never a live chain.
test(
  "real simulator handles deployments and mixed asset transfers",
  {
    skip: process.env.WALLETCHAN_TEST_ANVIL !== "1",
    timeout: 180_000,
  },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "walletchan-erc1155-"));
    const listener = createServer().listen(0, "127.0.0.1");
    await once(listener, "listening");
    const port = (listener.address() as { port: number }).port;
    await new Promise<void>((resolve) => listener.close(() => resolve()));
    const node = spawn(
      "anvil",
      [
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
        "--chain-id",
        "31337",
        "--silent",
      ],
      { stdio: "ignore" },
    );
    const url = `http://127.0.0.1:${port}`;
    const client = createPublicClient({
      transport: http(url, { retryCount: 0, timeout: 1000 }),
    });
    const rpc = (method: string, params: unknown[]) =>
      client.request({ method, params } as never);
    const local: Record<string, unknown> = {
      "swapTokenList:31337": { tokens: [], fetchedAt: Date.now() },
    };
    const area = (data: Record<string, unknown>) => ({
      async get(keys: string | string[]) {
        return Object.fromEntries(
          (typeof keys === "string" ? [keys] : keys).map((key) => [
            key,
            data[key],
          ]),
        );
      },
      async set(value: Record<string, unknown>) {
        Object.assign(data, value);
      },
    });
    const oldChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
    const originalFetch = globalThis.fetch;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const requestUrl =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (!requestUrl.startsWith(`${url}/`) && requestUrl !== url)
        throw new Error("Live network disabled for simulation regression");
      return originalFetch(input, init);
    }) as typeof fetch;
    Object.defineProperty(globalThis, "chrome", {
      configurable: true,
      value: {
        runtime: {
          getURL: (path: string) => `chrome-extension://fixture/${path}`,
        },
        storage: {
          local: area(local),
          sync: area({
            networksInfo: {
              Fixture: { chainId: 31337, rpcUrl: url, isCustom: true },
            },
          }),
          onChanged: { addListener() {} },
        },
      },
    });
    try {
      let ready = false;
      for (let i = 0; i < 60; i++) {
        try {
          await client.getChainId();
          ready = true;
          break;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      }
      assert.ok(ready, "local node started");
      await cp(
        new URL("./fixtures/SimulationAssets.sol", import.meta.url),
        join(dir, "SimulationAssets.sol"),
      );
      await cp(
        new URL("../gridplus/fixtures/Atomic.sol", import.meta.url),
        join(dir, "Atomic.sol"),
      );
      execFileSync(
        "forge",
        [
          "build",
          "--root",
          dir,
          "--contracts",
          ".",
          "--out",
          "out",
          "--evm-version",
          "cancun",
        ],
        { stdio: "pipe" },
      );
      const fixtures: Record<string, { address: Address; abi: Abi }> = {};
      for (const [index, name] of [
        "Fixture1155",
        "Fixture20",
        "Fixture721",
        "FixtureRouter",
        "FixtureMulticall",
      ].entries()) {
        const artifact = JSON.parse(
          await readFile(
            join(dir, "out", "SimulationAssets.sol", `${name}.json`),
            "utf8",
          ),
        );
        const address = (
          name === "FixtureMulticall"
            ? "0xcA11bde05977b3631167028862bE2a173976CA11"
            : `0x${String(index + 3).repeat(40)}`
        ) as Address;
        await rpc("anvil_setCode", [address, artifact.deployedBytecode.object]);
        fixtures[name] = { address, abi: artifact.abi };
      }
      const { simulateAssetChanges } =
        await import("../../src/chrome/simulation/singleSimulation");
      const { simulateBatchAssetChanges } =
        await import("../../src/chrome/simulation/batchSimulation");
      const { simulateBatchAssetChangesNonAtomic } =
        await import("../../src/chrome/simulation/nonAtomicBatch");
      const { simulateSafeAssetChanges } =
        await import("../../src/chrome/simulation/safeSimulation");
      const { callSimulatorWithLogs } =
        await import("../../src/chrome/simulation/simulatorCall");
      const { SIMULATOR_ABI } =
        await import("../../src/chrome/simulation/simulatorContract");
      const { buildIsolatedSimulatorOverride } =
        await import("../../src/chrome/simulation/simulatorOverride");
      const owner: Address = "0x1111111111111111111111111111111111111111";
      const peer: Address = "0x2222222222222222222222222222222222222222";
      const token = fixtures.Fixture1155.address;
      await t.test("delegated ERC-7821 self-call uses the actual execution verdict", async () => {
        const { encodeBatchCalls } = await import("../../src/chrome/batch/batchTxEncoding");
        const sender = "0x8888888888888888888888888888888888888888";
        const delegate = "0x9999999999999999999999999999999999999999";
        const atomic = JSON.parse(await readFile(join(dir, "out", "Atomic.sol", "Atomic.json"), "utf8"));
        await rpc("anvil_setCode", [delegate, atomic.deployedBytecode.object]);
        await rpc("anvil_setCode", [sender, `0xef0100${delegate.slice(2)}`]);
        await rpc("anvil_setBalance", [sender, "0x10"]);
        const { data } = encodeBatchCalls([
          { to: peer, value: "0x3", data: "0x" },
          {
            to: fixtures.Fixture20.address,
            data: encodeFunctionData({
              abi: fixtures.Fixture20.abi,
              functionName: "transfer",
              args: [peer, 37n],
            }),
          },
        ], sender);
        const tx = { from: sender, to: sender, data, chainId: 31337 };
        await client.call({ account: sender, to: sender, data: data as Hex });
        const preview = await simulateAssetChanges(tx, sender);
        assert.equal(preview.simulationFailed, false);
        assert.equal(preview.txSuccess, true);
        assert.equal(preview.nativeChange?.rawDelta, "-3");
        assert.equal(preview.tokenChanges[0]?.rawDelta, "-37");
        // The identical inner transfer succeeds in isolation, but this delegate rejects outer value.
        const rejected = await simulateAssetChanges({ ...tx, value: "0x1" }, sender);
        assert.equal(rejected.simulationFailed, false);
        assert.equal(rejected.txSuccess, false);
        assert.equal(rejected.nativeChange, null);
        assert.deepEqual(rejected.tokenChanges, []);
        assert.deepEqual(rejected.approvalChanges, []);

        // A valid ABI prefix with trailing bytes must not yield a partial preview.
        const ambiguous = await simulateAssetChanges({ ...tx, data: data + "00" }, sender);
        assert.equal(ambiguous.simulationFailed, true);
        assert.equal(ambiguous.txSuccess, true);
        assert.equal(ambiguous.nativeChange, null);

        await rpc("anvil_setCode", [sender, "0x"]);
        const inactive = await simulateAssetChanges(tx, sender);
        assert.equal(inactive.simulationFailed, true);
        assert.equal(inactive.txSuccess, true);
        assert.deepEqual(inactive.tokenChanges, []);
      });
      const mint = JSON.parse(
        await readFile(
          join(dir, "out", "SimulationAssets.sol", "ConstructorMint.json"),
          "utf8",
        ),
      );
      const deploy = (
        nonce: number | undefined,
        existing: Address,
        fail = false,
      ) =>
        simulateAssetChanges(
          {
            from: owner,
            to: null,
            nonce,
            chainId: 31337,
            value: existing === zeroAddress ? "0x0" : "0x1",
            data: encodeDeployData({
              abi: mint.abi,
              bytecode: mint.bytecode.object,
              args: [
                existing,
                fail,
                getContractAddress({ from: owner, nonce: BigInt(nonce ?? 0) }),
              ],
            }),
          },
          owner,
        );
      for (const nonce of [undefined, 1, 7]) {
        const preview = await deploy(nonce, zeroAddress);
        assert.equal(preview.simulationFailed, false);
        assert.equal(preview.txSuccess, true);
        assert.equal(preview.tokenChanges.length, 1);
        const [change] = preview.tokenChanges;
        assert.equal(
          change.address,
          getContractAddress({ from: owner, nonce: BigInt(nonce ?? 0) }),
        );
        assert.equal(change.name, "Constructor Token");
        assert.equal(change.symbol, "CTOR");
        assert.equal(change.decimals, 6);
        assert.equal(change.formattedAmount, "123.45");
        assert.equal(change.direction, "in");
        assert.equal(
          await client.getCode({ address: change.address as Address }),
          undefined,
        );
      }
      for (const selectedNonce of [0, 7]) {
        const mixed = await deploy(selectedNonce, fixtures.Fixture20.address);
        assert.equal(mixed.nativeChange?.rawDelta, "-1");
        assert.equal(mixed.tokenChanges.length, 2);
        assert.equal(
          mixed.tokenChanges.find((c) => c.symbol === "F20")?.rawDelta,
          String(2n * 10n ** 18n),
        );
        const failed = await deploy(
          selectedNonce,
          fixtures.Fixture20.address,
          true,
        );
        assert.equal(failed.simulationFailed, false);
        assert.equal(failed.txSuccess, false);
        assert.deepEqual(failed.tokenChanges, []);
        assert.equal(failed.nativeChange, null);
      }

      await t.test(
        "constructor mint works with only eth_call and state overrides",
        async () => {
          const { simulateDeployment } =
            await import("../../src/chrome/simulation/deploymentSimulation");
          const limited = createPublicClient({
            transport: http(url, { retryCount: 0 }),
          });
          const request = limited.request.bind(limited);
          limited.request = (async (args, options) => {
            if (args.method !== "eth_call") throw { code: -32601 };
            return request(args, options);
          }) as typeof limited.request;
          const result = await simulateDeployment(
            limited,
            {
              chainId: 31337,
              nonce: 0,
              data: encodeDeployData({
                abi: mint.abi,
                bytecode: mint.bytecode.object,
                args: [
                  zeroAddress,
                  false,
                  getContractAddress({ from: owner, nonce: 0n }),
                ],
              }),
            },
            owner,
          );
          assert.equal(result.txSuccess, true);
          assert.equal(result.tokenChanges[0]?.symbol, "CTOR");
          assert.equal(result.tokenChanges[0]?.formattedAmount, "123.45");
        },
      );
      const collection = JSON.parse(
        await readFile(
          join(
            dir,
            "out",
            "SimulationAssets.sol",
            "ConstructorCollection.json",
          ),
          "utf8",
        ),
      );
      const existingCollection = "0x8888888888888888888888888888888888888888";
      await rpc("anvil_setCode", [
        existingCollection,
        collection.deployedBytecode.object,
      ]);
      for (const nonce of [0, 7]) {
        for (const enumerable of [true, false]) {
          await t.test(
            `nonce ${nonce} captures ${enumerable ? "enumerable" : "counter-only"} constructor NFTs once`,
            async () => {
              const result = await simulateAssetChanges(
                {
                  from: owner,
                  to: null,
                  nonce,
                  chainId: 31337,
                  data: encodeDeployData({
                    abi: collection.abi,
                    bytecode: collection.bytecode.object,
                    args: [enumerable, existingCollection],
                  }),
                },
                owner,
              );
              assert.equal(result.simulationFailed, false);
              assert.equal(result.txSuccess, true);
              const predicted = getContractAddress({
                from: owner,
                nonce: BigInt(nonce),
              });
              const minted = result.tokenChanges.find(
                (c) => c.address === predicted,
              );
              assert.equal(minted?.symbol, "CNFT");
              assert.equal(minted?.name, "Constructor Collection");
              assert.equal(minted?.nft?.tokenId, "77");
              assert.equal(minted?.nft?.metadata?.name, "Constructor NFT");
              const existing = result.tokenChanges.find(
                (c) => c.address === existingCollection,
              );
              assert.equal(existing?.nft?.tokenId, "0");
              assert.equal(existing?.nft?.metadata?.name, "Constructor NFT");
              assert.equal(result.tokenChanges.length, 2);
            },
          );
        }
      }

      const preflight = await client.multicall({
        multicallAddress: fixtures.FixtureMulticall.address,
        contracts: [
          {
            address: fixtures.Fixture20.address,
            abi: fixtures.Fixture20.abi,
            functionName: "balanceOf",
            args: [owner],
          },
        ],
      });
      assert.equal(
        preflight[0].status,
        "success",
        String(preflight[0].status === "failure" ? preflight[0].error : ""),
      );
      const { getSimulationClient } =
        await import("../../src/chrome/simulation/client");
      const productionClient = await getSimulationClient(31337);
      const { preflightAssetCandidates } =
        await import("../../src/chrome/erc20CandidatePreflight");
      assert.deepEqual(
        await preflightAssetCandidates(
          productionClient!,
          31337,
          owner,
          [fixtures.Fixture20.address],
          fixtures.FixtureMulticall.address,
        ),
        [fixtures.Fixture20.address],
      );
      const encoded = (name: string, fn: string, args: unknown[]) => ({
        to: fixtures[name].address,
        data: encodeFunctionData({
          abi: fixtures[name].abi,
          functionName: fn,
          args,
        }),
        value: "0x0",
      });
      const outgoing = encoded("Fixture1155", "safeTransferFrom", [
        owner,
        peer,
        7n,
        3n,
        "0x",
      ]);
      const incoming = encoded("Fixture1155", "safeTransferFrom", [
        peer,
        owner,
        7n,
        5n,
        "0x",
      ]);
      const run = (call: { to: string; data: Hex; value?: string }) =>
        simulateAssetChanges({ ...call, from: owner, chainId: 31337 }, owner, {
          includeApprovals: false,
        });

      await t.test(
        "single sends and receives use exact IDs and quantities",
        async () => {
          const out = await run(outgoing),
            into = await run(incoming);
          assert.equal(out.txSuccess, true);
          assert.equal(out.simulationFailed, false);
          assert.equal(out.tokenChanges[0]?.direction, "out");
          assert.equal(out.tokenChanges[0]?.rawDelta, "-3");
          assert.equal(out.tokenChanges[0]?.nft?.tokenId, "7");
          assert.equal(into.tokenChanges.length, 1);
          assert.equal(into.tokenChanges[0]?.nft?.amount, "5");
          assert.ok(into.tokenChanges[0]?.nft?.tokenUri?.startsWith("data:"));
        },
      );
      await t.test(
        "batch transfer, nested calls, round trips and caught reverts",
        async () => {
          const batch = await run(
            encoded("Fixture1155", "safeBatchTransferFrom", [
              owner,
              peer,
              [7n, 9n],
              [3n, 8n],
              "0x",
            ]),
          );
          assert.deepEqual(
            batch.tokenChanges.map((entry) => entry.rawDelta),
            ["-3", "-8"],
          );
          const nested = await run(
            encoded("FixtureRouter", "nested", [token, peer]),
          );
          assert.equal(nested.tokenChanges[0]?.rawDelta, "-3");
          const roundTrip = await run(
            encoded("FixtureRouter", "roundTrip", [token, peer]),
          );
          assert.deepEqual(roundTrip.tokenChanges, []);
          const caught = await run(
            encoded("FixtureRouter", "caught", [token, peer]),
          );
          assert.deepEqual(
            caught.tokenChanges.map((entry) => [
              entry.nft?.tokenId,
              entry.rawDelta,
            ]),
            [["9", "-2"]],
          );
          const revert = await run(
            encoded("FixtureRouter", "failAfterTransfer", [token, owner, peer]),
          );
          assert.equal(revert.txSuccess, false);
          assert.deepEqual(revert.tokenChanges, []);
        },
      );
      await t.test(
        "mixed atomic, non-atomic and Safe previews preserve ERC-20/ERC-721/native changes",
        async () => {
          const calls = [
            outgoing,
            encoded("Fixture20", "transfer", [peer, 2n * 10n ** 18n]),
            encoded("Fixture721", "safeTransferFrom", [owner, peer, 1n]),
            encoded("Fixture721", "safeTransferFrom", [peer, owner, 2n]),
            { to: peer, data: "0x" as Hex, value: "0x1" },
          ];
          for (const preview of [
            () =>
              simulateBatchAssetChanges(calls, owner, 31337, {
                includeApprovals: false,
              }),
            () => simulateBatchAssetChangesNonAtomic(calls, owner, 31337),
            () => simulateSafeAssetChanges(calls, owner, undefined, 31337),
          ]) {
            const result = await preview();
            assert.deepEqual(
              await preflightAssetCandidates(
                productionClient!,
                31337,
                owner,
                [
                  fixtures.Fixture20.address,
                  fixtures.Fixture721.address,
                  token,
                ],
                fixtures.FixtureMulticall.address,
              ),
              [fixtures.Fixture20.address, fixtures.Fixture721.address, token],
              "multicall still reads all token standards after preview",
            );
            assert.equal(result.simulationFailed, false);
            assert.equal(result.txSuccess, true);
            assert.equal(result.nativeChange?.rawDelta, "-1");
            assert.equal(
              result.tokenChanges.find(
                (entry) => entry.address.toLowerCase() === token,
              )?.rawDelta,
              "-3",
            );
            assert.equal(
              result.tokenChanges.find(
                (entry) =>
                  entry.address.toLowerCase() === fixtures.Fixture20.address,
              )?.rawDelta,
              "-2000000000000000000",
            );
            // Hook receipt remains detailed even when ERC-721 count nets to zero.
            assert.equal(
              result.tokenChanges.find(
                (entry) => entry.nft?.standard === "erc721",
              )?.nft?.tokenId,
              "2",
            );
          }
        },
      );
      await t.test(
        "Ledger/Trezor/Bankr/local signer addresses share the same unsigned preview",
        async () => {
          for (const [index, type] of [
            "privateKey",
            "seedPhrase",
            "ledger",
            "trezor",
            "bankr",
            "impersonator",
          ].entries()) {
            const sender =
              `0x${(index + 10).toString(16).repeat(40)}` as Address;
            local.accounts = [{ id: type, type, address: sender }];
            const creation = await simulateAssetChanges(
              {
                from: sender,
                to: null,
                chainId: 31337,
                data: encodeDeployData({
                  abi: mint.abi,
                  bytecode: mint.bytecode.object,
                  args: [
                    zeroAddress,
                    false,
                    getContractAddress({ from: sender, nonce: 0n }),
                  ],
                }),
              },
              sender,
            );
            assert.equal(creation.tokenChanges[0]?.rawDelta, "123450000", type);
            const call = encoded("Fixture1155", "safeTransferFrom", [
              sender,
              peer,
              7n,
              3n,
              "0x",
            ]);
            const result = await simulateAssetChanges(
              { ...call, from: sender, chainId: 31337 },
              sender,
              { includeApprovals: false },
            );
            assert.equal(result.tokenChanges[0]?.rawDelta, "-3", type);
          }
        },
      );
      await t.test(
        "real callTracer works when simulateV1 is unavailable",
        async () => {
          const tracerClient = createPublicClient({
            transport: http(url, { retryCount: 0 }),
          });
          const request = tracerClient.request.bind(tracerClient);
          tracerClient.request = (async (args: any, options: any) => {
            if (args.method === "eth_simulateV1") throw { code: -32601 };
            return request(args, options);
          }) as typeof tracerClient.request;
          const result = await callSimulatorWithLogs(tracerClient, {
            account: owner,
            to: owner,
            gas: 10_000_000n,
            data: encodeFunctionData({
              abi: SIMULATOR_ABI,
              functionName: "simulate",
              args: [outgoing.to, 0n, outgoing.data, [token]],
            }),
            stateOverride: [
              buildIsolatedSimulatorOverride(owner, 100_000n * 10n ** 18n),
            ],
          });
          assert.equal(result.erc1155Deltas?.[0].delta, -3n);
        },
      );
      await t.test("atomic allowance fallback reads the grant after the router spends it", async () => {
        const { projectStaticApprovalFallback } = await import("../../src/chrome/simulation/approvalFallback");
        const { discoverApprovalIntents } = await import("../../src/chrome/simulation/approvalIntents");
        const approve = encoded("Fixture20", "approve", [fixtures.FixtureRouter.address, 10n]);
        const spend = (amount: bigint) => encoded("FixtureRouter", "spend", [fixtures.Fixture20.address, amount]);
        for (const spent of [0n, 6n, 10n, 11n]) {
          const calls = [approve, spend(spent)];
          const { intents } = discoverApprovalIntents(calls, owner);
          const changes = await projectStaticApprovalFallback(client, calls, owner, intents);
          assert.deepEqual(
            changes.map(row => [row.verification, row.previousAmount, row.remainingAmount]),
            spent === 11n ? [["unverified", null, null]] :
              spent === 10n ? [] : [["verified", "0", String(10n - spent)]],
          );
        }
      });
      await t.test("without eth_simulateV1, only an atomic batch can establish full consumption", async t => {
        const localFetch = globalThis.fetch;
        const { WALLETCHAN_SWAP_API_BASE } = await import("../../src/constants/externalUrls");
        const priceUrl = `${WALLETCHAN_SWAP_API_BASE}/token-price?chainId=31337&address=${fixtures.Fixture20.address}`;
        const unexpected: string[] = [];
        local.addressContacts = [{ address: fixtures.FixtureRouter.address, label: "Fixture router" }];
        t.after(() => {
          globalThis.fetch = localFetch;
          assert.deepEqual(unexpected, []);
        });
        globalThis.fetch = (input, init) => {
          const target = new URL(input instanceof Request ? input.url : input);
          if (target.href === priceUrl) return Promise.resolve(Response.json({ priceUsd: 1 }));
          if (target.origin !== url) {
            unexpected.push(target.href);
            throw new Error("Unexpected request during allowance simulation");
          }
          const request = JSON.parse(String(init?.body || "{}"));
          if (request.method === "eth_simulateV1") {
            return Promise.resolve(Response.json({
              id: request.id, jsonrpc: "2.0", error: { code: -32601, message: "method not found" },
            }));
          }
          return localFetch(input, init);
        };
        const calls = [
          encoded("Fixture20", "approve", [fixtures.FixtureRouter.address, 10n]),
          encoded("FixtureRouter", "spend", [fixtures.Fixture20.address, 10n]),
        ];
        for (const [index, type] of [
          "privateKey", "seedPhrase", "bankr", "ledger", "trezor", "gridplus", "impersonator",
        ].entries()) {
          const sender = `0x${String(index).padStart(40, "a")}`;
          local.accounts = [{ id: type, type, address: sender }];
          const preview = await simulateBatchAssetChanges(calls, sender, 31337);
          assert.equal(preview.simulationFailed, false, type);
          assert.equal(preview.txSuccess, true, type);
          assert.equal(preview.approvalDetectionIncomplete, true, type);
          assert.deepEqual(preview.approvalChanges, [], type);
        }
        const single = await simulateAssetChanges({ ...calls[0], from: owner, chainId: 31337 }, owner);
        assert.deepEqual(single.approvalChanges.map(row => [row.verification, row.remainingAmount]), [["verified", "10"]]);
        for (const preview of [
          await simulateBatchAssetChangesNonAtomic(calls, owner, 31337),
          await simulateSafeAssetChanges(calls, owner, undefined, 31337),
          await simulateBatchAssetChanges([...calls, { data: "0x00" }], owner, 31337),
          await simulateAssetChanges({ ...calls[0], from: peer, chainId: 31337 }, owner),
        ]) {
          assert.deepEqual(preview.approvalChanges.map(row => row.verification), ["unverified"]);
        }
      });
    } finally {
      globalThis.fetch = originalFetch;
      if (oldChrome) Object.defineProperty(globalThis, "chrome", oldChrome);
      else Reflect.deleteProperty(globalThis, "chrome");
      if (node.exitCode === null) {
        const exited = once(node, "exit");
        node.kill("SIGTERM");
        await exited;
      }
      await rm(dir, { recursive: true, force: true });
    }
  },
);
