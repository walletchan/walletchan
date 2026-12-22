import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { createTestClient, http, parseAbi, publicActions, zeroAddress, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { mainnet, bsc, sepolia, base, monad } from "viem/chains";
import { contracts, matchesRescueRuntime } from "../../src/chrome/rescue/contracts";
import { defaultRescueRelay, rescueFeeTerms } from "../../src/chrome/rescue/capabilities";
import { signRescue } from "../../src/chrome/rescue/envelope";
import { outcome, readClient, snapshot } from "../../src/chrome/rescue/network";
import { rescueSubmission } from "../../src/chrome/rescue/relay";
import { NETWORK_RPC_URLS_STORAGE_KEY } from "../../src/lib/chains";
import {
  buildErc7710DelegationTypedData,
  buildSignedErc7710Delegation,
  encodeDisableErc7710Delegation,
  hashErc7710Delegation,
  randomSaltHex,
} from "../../src/chrome/erc7715/delegationSigning";

const dir = process.env.WALLETCHAN_RESCUE_NETWORKS;
for (const [chain, prefix] of [
  [mainnet, "ethereum"], [bsc, "bsc"], [sepolia, "ethereum-sepolia"], [base, "base"], [monad, "monad"],
] as const) {
  test(
    "offline rescue review and receipt using " + chain.name + " runtimes",
    { skip: !dir, timeout: 20000 },
    async (t) => {
      const chainId = chain.id;
      const node = spawn("anvil", [
        "--chain-id",
        String(chainId),
        "--hardfork",
        "prague",
        "--host",
        "127.0.0.1",
        "--port",
        "0",
        "--block-base-fee-per-gas",
        chainId === 56 ? "0" : "1000000000",
      ]);
      t.after(() => {
        node.kill();
      });
      const rpcUrl = await new Promise<string>((resolve, reject) => {
        node.on("error", reject);
        node.on("exit", () => reject(Error("Anvil exited")));
        node.stdout.on("data", (chunk) => {
          const port = /Listening on 127\.0\.0\.1:(\d+)/.exec(String(chunk))?.[1];
          if (port) resolve("http://127.0.0.1:" + port);
        });
      });
      let includeDataFee = false;
      const originalFetch = globalThis.fetch;
      const requestSizes: number[] = [];
      t.mock.method(globalThis, "fetch", (url: RequestInfo | URL, init?: RequestInit) => {
        assert.equal(new URL(url instanceof Request ? url.url : String(url)).origin, rpcUrl);
        const body = JSON.parse(String(init?.body));
        requestSizes.push(Array.isArray(body) ? body.length : 1);
        const response = originalFetch(url, init);
        if (!includeDataFee || JSON.parse(String(init?.body)).method !== "eth_getTransactionReceipt")
          return response;
        return response.then(async (res) => {
          const body = await res.json();
          body.result.l1Fee = "0x1";
          return Response.json(body);
        });
      });
      const previous = Object.getOwnPropertyDescriptor(globalThis, "chrome");
      t.after(() => {
        if (previous) Object.defineProperty(globalThis, "chrome", previous);
        else Reflect.deleteProperty(globalThis, "chrome");
      });
      const active = { chainId, rpcUrl, hidden: true };
      let developer = false;
      Object.defineProperty(globalThis, "chrome", {
        configurable: true,
        value: {
          storage: {
            sync: { get: async () => ({ networksInfo: { selected: active } }) },
            local: {
              get: async () => ({
                [NETWORK_RPC_URLS_STORAGE_KEY]: {
                  [chainId]: [{ url: rpcUrl, allowImpersonatedTransactions: developer }],
                },
              }),
            },
          },
        },
      });
      await assert.rejects(readClient(chainId), /Enable/);
      active.hidden = false;
      developer = true;
      await assert.rejects(readClient(chainId), /non-developer/);
      developer = false;
      const otherId = chainId === 1 ? 56 : 1;
      active.chainId = otherId;
      await assert.rejects(readClient(otherId), /different network/);
      active.chainId = chainId;

      const client = createTestClient({
        chain,
        mode: "anvil",
        transport: http(rpcUrl, { retryCount: 0 }),
        cacheTime: 0,
      }).extend(publicActions);
      const fresh = () => privateKeyToAccount(generatePrivateKey());
      const source = fresh(),
        payer = fresh(),
        old = fresh().address;
      const native = { kind: "native", token: zeroAddress, id: "0" } as const;
      const read = () => snapshot(source.address, payer.address, payer.address, [native], chainId);
      await assert.rejects(read(), /Can’t verify the rescue contracts/);
      const unfundedReview = (assets: Parameters<typeof snapshot>[3]) =>
        snapshot(source.address, payer.address, payer.address, assets, chainId, undefined, "review");
      await assert.rejects(unfundedReview([native]), /gas payer doesn’t have enough .*Can’t verify the rescue contracts/);
      for (const k of Object.keys(contracts) as (keyof typeof contracts)[]) {
        const bytecode = readFileSync(dir + "/" + prefix + "-" + k, "utf8").trim() as Hex;
        assert.equal(matchesRescueRuntime(k, chainId, bytecode), true);
        assert.equal(matchesRescueRuntime(k, chainId, (bytecode + "00") as Hex), false);
        if (k === "DelegationManager" || k === "EIP7702StatelessDeleGatorImpl")
          assert.equal(matchesRescueRuntime(k, otherId, bytecode), false);
        await client.setCode({ address: contracts[k], bytecode });
      }
      await client.setBalance({ address: payer.address, value: 1n });
      await client.mine({ blocks: 1 });
      const broken = { kind: "erc20" as const, token: fresh().address, id: "0" };
      await assert.rejects(unfundedReview([broken]), /gas payer doesn’t have enough .*Can’t check the selected assets/);
      await client.setBalance({ address: payer.address, value: 10n ** 18n });
      await client.setCode({ address: old, bytecode: "0x60006000fd" });
      await client.setCode({ address: source.address, bytecode: ("0xef0100" + old.slice(2)) as Hex });
      await client.mine({ blocks: 1 });
      await assert.rejects(read(), /no longer in this wallet/);
      const expected = await snapshot(source.address, payer.address, payer.address, [native], chainId, [
        { ...native, amount: "77" },
      ]);
      assert.equal(expected.assets[0].amount, "77");
      // ownerOf reverts for unminted IDs. Only the sponsored flow can mint
      // the NFT in the very transaction that forwards it.
      const unminted = { kind: "erc721", token: old, id: "0", amount: "1" } as const;
      const beforeMint = await snapshot(source.address, payer.address, payer.address, [unminted],
        chainId, [unminted], "confirm");
      assert.deepEqual(beforeMint.before, ["0"]);
      await assert.rejects(unfundedReview([unminted]), /Can’t check the selected assets/);
      await assert.rejects(
        snapshot(source.address, payer.address, payer.address, [native], chainId, []),
        /minimum/,
      );
      await client.setBalance({ address: source.address, value: 123n });
      await client.mine({ blocks: 1 });
      // A delegated payer can also receive the rescued funds. Use a separate
      // recipient first to exercise each eligibility check independently.
      const recipient = fresh().address;
      const receiver = fresh().address;
      const designation = ("0xef0100" + receiver.slice(2)) as Hex;
      await client.setCode({ address: receiver, bytecode: "0x00" });
      await client.setCode({ address: recipient, bytecode: designation });
      await client.mine({ blocks: 1 });
      // Ten independently executed token balance reads should cost one HTTP
      // request per address. Confirmation repeats all checks and captures the
      // recipient baseline, while only review needs a priority fee suggestion.
      const tokens = Array.from({ length: 10 }, () => ({ kind: "erc20" as const, token: fresh().address, id: "0" }));
      for (const { token } of tokens) await client.setCode({ address: token, bytecode: "0x602a60005260206000f3" });
      await client.mine({ blocks: 1 });
      for (const size of [1, 10]) {
        requestSizes.length = 0;
        const review = await snapshot(source.address, payer.address, recipient, tokens.slice(0, size), chainId, undefined, "review");
        assert.deepEqual(requestSizes, [1, 1, 8, ...(defaultRescueRelay(chainId) === "public" ? [1] : []), 9, size, ...(defaultRescueRelay(chainId) === "public" ? [1] : [])]);
        assert.equal(review.guidedFees?.insufficientFunds, false);
        assert.deepEqual(review.assets.map(a => a.amount), Array(size).fill("42"));
        assert.deepEqual(review.before, []);
        requestSizes.length = 0;
        const confirmed = await snapshot(source.address, payer.address, recipient, tokens.slice(0, size), chainId, undefined, "confirm");
        assert.deepEqual(requestSizes, [1, 1, 8, 9, ...(size === 1 ? [2] : [10, 10])]);
        assert.deepEqual(confirmed.before, Array(size).fill("42"));
      }
      await snapshot(source.address, payer.address, recipient, [native], chainId);
      const contract = await snapshot(source.address, payer.address, receiver, [native], chainId);
      assert.equal(contract.recipientCode, "0x00");
      await assert.rejects(snapshot(source.address, old, recipient, [native], chainId), /contract account/i);
      await client.setCode({ address: payer.address, bytecode: designation });
      await client.mine({ blocks: 1 });
      const { guidedFees } = await snapshot(source.address, payer.address, payer.address, [native], chainId, undefined, "review");
      assert.ok(guidedFees);
      // A delegated recipient may run arbitrary code. Private routes cannot measure this call.
      if (defaultRescueRelay(chainId) !== "public") assert.equal(guidedFees.gas, "500000");
      const current = await read();
      assert.equal(current.delegate, old.toLowerCase());
      assert.equal(current.assets[0].amount, "123");
      const { tip, maxFee } = rescueFeeTerms(chainId, current.baseFee, current.networkTip);
      const expires = Math.floor(Date.now() / 1000) + 100;
      const raw = await signRescue(source, payer, {
        ...current,
        recipient: payer.address,
        chainId,
        expires,
        gas: BigInt(guidedFees.gas),
        maxFeePerGas: maxFee,
        maxPriorityFeePerGas: tip,
      });
      const route = defaultRescueRelay(chainId);
      const relay = rescueSubmission(raw, current.blockNumber, chainId, route, rpcUrl);
      const hash = relay.hash;
      if (route === "public") {
        assert.equal(relay.maxBlock, undefined);
        await assert.rejects(
          relay.send(() => {}),
          /Simulation required/,
        );
        await relay.simulate(() => {});
        assert.equal(await relay.send(() => {}), true);
        await assert.rejects(relay.send(() => {}));
      } else {
        assert.equal(await client.sendRawTransaction({ serializedTransaction: raw }), hash);
      }
      await client.waitForTransactionReceipt({ hash, pollingInterval: 40, timeout: 3500 });
      const record = {
        chainId,
        hash,
        payer: payer.address,
        recipient: payer.address,
        expires,
        assets: current.assets,
        before: current.before,
        relay: route,
        maxBlock: relay.maxBlock?.toString(),
      };
      assert.equal(await outcome(record), "Included · verifying receipt");
      await client.mine({ blocks: 2 });
      assert.equal(await outcome(record), "Assets received");
      assert.equal(
        await outcome({ ...record, before: [String(BigInt(current.before[0]) + 1n)] }),
        "Included · check destination balances",
      );
      if (chainId === 8453) {
        includeDataFee = true;
        assert.equal(
          await outcome({ ...record, before: [String(BigInt(current.before[0]) + 1n)] }),
          "Assets received",
        );
        includeDataFee = false;
      }
      assert.equal(
        await outcome({ ...record, assets: [], before: [] }),
        "Transaction included · verify the outcome in Activity",
      );
      assert.equal(await outcome({ ...record, payer: old }), "Inclusion unverified · checking again…");
      assert.equal(await outcome(record), "Assets received");
      assert.equal(await client.getBalance({ address: source.address }), 0n);
      assert.equal(await client.getCode({ address: payer.address }), designation.toLowerCase());

      // A nested manager call must see the source as msg.sender, even with
      // zero native balance and a separate payer redeeming the rescue batch.
      const salt = randomSaltHex();
      const typedData = buildErc7710DelegationTypedData({
        chainId,
        delegator: source.address,
        delegate: recipient,
        caveats: [],
        salt,
      });
      const grant = buildSignedErc7710Delegation({
        typedData,
        caveats: [],
        salt,
        signature: await source.signTypedData(typedData),
      });
      const disabled = () =>
        client.readContract({
          address: contracts.DelegationManager,
          abi: parseAbi(["function disabledDelegations(bytes32) view returns (bool)"]),
          functionName: "disabledDelegations",
          args: [hashErc7710Delegation(grant)],
        });
      assert.equal(await disabled(), false);
      const revoke = await signRescue(source, payer, {
        calls: [{ to: contracts.DelegationManager, data: encodeDisableErc7710Delegation(grant), value: 0n }],
        chainId,
        recipient: payer.address,
        assets: [],
        expires,
        gas: 950000n,
        maxFeePerGas: maxFee,
        maxPriorityFeePerGas: tip,
        sourceNonce: await client.getTransactionCount({ address: source.address }),
        payerNonce: await client.getTransactionCount({ address: payer.address }),
      });
      const revokeHash = await client.sendRawTransaction({ serializedTransaction: revoke });
      const receipt = await client.waitForTransactionReceipt({
        hash: revokeHash,
        pollingInterval: 40,
        timeout: 3500,
      });
      assert.equal(receipt.status, "success");
      assert.equal(await disabled(), true);
    },
  );
}
