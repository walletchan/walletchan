import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import {
  createTestClient,
  decodeFunctionData,
  encodePacked,
  http,
  keccak256,
  parseAbi,
  encodeFunctionData,
  parseTransaction,
  publicActions,
  zeroAddress,
  zeroHash,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { mainnet } from "viem/chains";
import { encodeBatchCalls } from "../../src/chrome/batch/batchTxEncoding";
import { contracts, runtimeHashes } from "../../src/chrome/rescue/contracts";
import { redemptionAbi, signRescue, transfer, type Holding } from "../../src/chrome/rescue/envelope";

test("one zero-value redemption wraps the wallet batch verbatim and rejects nested self-calls", async () => {
  const fresh = () => privateKeyToAccount(generatePrivateKey());
  const source = fresh(), payer = fresh(), recipient = fresh().address;
  const calls = [
    { to: recipient, value: 5n, data: "0x" },
    { to: fresh().address, value: 0n, data: "0x1234" },
  ] as const;
  const plan = {
    recipient, assets: [], sourceNonce: 0, payerNonce: 1, expires: 12345,
    gas: 500000n, maxFeePerGas: 10n, maxPriorityFeePerGas: 1n,
  };
  const raw = await signRescue(source, payer, { ...plan, calls: [...calls] });
  const tx = parseTransaction(raw);
  assert.ok(tx.type === "eip7702" && tx.data);
  assert.equal(tx.to?.toLowerCase(), contracts.DelegationManager.toLowerCase());
  assert.equal(tx.value ?? 0n, 0n);
  const { args: [contexts, modes, executions] } = decodeFunctionData({ abi: redemptionAbi, data: tx.data });
  assert.equal(contexts.length, 1);
  assert.deepEqual(modes, [zeroHash]);
  const batch = encodeBatchCalls([{ ...calls[0], value: "0x5" }, { ...calls[1], value: "0x0" }], source.address);
  const data = batch.data as Hex;
  assert.deepEqual(executions, [encodePacked(["address", "uint256", "bytes"], [source.address, 0n, data])]);
  await assert.rejects(
    signRescue(source, payer, { ...plan, calls: [{ to: source.address, value: 0n, data }] }),
    /self-recursion/,
  );
});

const dir = process.env.WALLETCHAN_RESCUE_RUNTIME;
test(
  "sponsored replacement, transfer, replay and lost nonce race on pinned v1.3 runtimes",
  { skip: !dir },
  async (t) => {
    const port = 20000 + (process.pid % 30000);
    const node = spawn("anvil", [
      "--chain-id",
      "1",
      "--hardfork",
      "prague",
      "--port",
      String(port),
      "--host",
      "127.0.0.1",
    ]);
    t.after(() => {
      node.kill();
    });
    await new Promise<void>((resolve, reject) => {
      node.on("error", reject);
      node.on("exit", () => reject(Error("Anvil exited")));
      node.stdout.on("data", (b) => {
        if (String(b).includes("Listening on")) resolve();
      });
    });
    const client = createTestClient({
      chain: mainnet,
      mode: "anvil",
      transport: http("http://127.0.0.1:" + port),
    }).extend(publicActions);
    for (const k of Object.keys(contracts) as (keyof typeof contracts)[]) {
      const bytecode = readFileSync(dir + "/" + k, "utf8").trim() as Hex;
      assert.equal(keccak256(bytecode), runtimeHashes[k]);
      await client.setCode({ address: contracts[k], bytecode });
    }
    const fresh = () => privateKeyToAccount(generatePrivateKey());
    const source = fresh(),
      payer = fresh(),
      recipient = fresh().address,
      old = fresh().address;
    await client.setBalance({ address: payer.address, value: 10n ** 18n });
    await client.setCode({ address: old, bytecode: "0x60006000fd" });
    const hostile = ("0xef0100" + old.slice(2)) as Hex;
    await client.setCode({ address: source.address, bytecode: hostile });
    await client.setBalance({ address: source.address, value: 123n });
    const solc = process.env.SOLC ?? "solc";
    const output = execFileSync(solc, ["--combined-json", "bin-runtime", "tests/rescue/Assets.sol"], {
      encoding: "utf8",
    });
    const bytecode = ("0x" + JSON.parse(output).contracts["tests/rescue/Assets.sol:Assets"]["bin-runtime"]) as Hex;
    const erc20 = fresh().address,
      erc721 = fresh().address,
      erc1155 = fresh().address;
    const abi = parseAbi([
      "function mint(address)",
      "function balanceOf(address) view returns (uint256)",
      "function ownerOf(uint256) view returns (address)",
      "function balanceOf(address,uint256) view returns (uint256)",
    ]);
    for (const token of [erc20, erc721, erc1155]) {
      await client.setCode({ address: token, bytecode });
      const hash = await client.sendRawTransaction({
        serializedTransaction: await payer.signTransaction({
          chainId: 1,
          gas: 250000n,
          gasPrice: 4000000000n,
          nonce: await client.getTransactionCount({ address: payer.address }),
          to: token,
          data: encodeFunctionData({ abi, functionName: "mint", args: [source.address] }),
        }),
      });
      await client.waitForTransactionReceipt({ hash, pollingInterval: 50 });
    }
    const assets: Holding[] = [
      { kind: "native", token: zeroAddress, amount: "123", id: "0" },
      { kind: "erc20", token: erc20, amount: "2", id: "0" },
      { kind: "erc721", token: erc721, amount: "1", id: "1" },
      { kind: "erc721", token: erc721, amount: "1", id: "2" },
      { kind: "erc1155", token: erc1155, amount: "4", id: "7" },
    ];
    const fees = { gas: 1600000n, maxFeePerGas: 5_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n };
    const raw = await signRescue(source, payer, {
      ...fees,
      recipient,
      sourceNonce: 0,
      payerNonce: 3,
      expires: Number((await client.getBlock()).timestamp) + 90,
      assets,
    });
    const submit = async (serializedTransaction: Hex) => {
      const hash = await client.sendRawTransaction({ serializedTransaction });
      return (await client.waitForTransactionReceipt({ hash, pollingInterval: 50, timeout: 2500 })).status;
    };
    // With no balance checks, only the signed execution binds the mint recipient.
    // Re-signing the outer transaction must not let the payer redirect it.
    const mintCase = await client.snapshot();
    const mint = (to: Hex) => encodeFunctionData({ abi, functionName: "mint", args: [to] });
    const original = await signRescue(source, payer, {
      ...fees, recipient, sourceNonce: 0, payerNonce: 3,
      expires: Number((await client.getBlock()).timestamp) + 90,
      assets: [],
      calls: [{ to: erc20, value: 0n, data: mint(recipient) }],
    });
    const tx = parseTransaction(original);
    assert.ok(tx.type === "eip7702" && tx.data);
    const { args: [contexts, modes, executions] } = decodeFunctionData({ abi: redemptionAbi, data: tx.data });
    assert.deepEqual(modes, [zeroHash]);
    assert.equal(executions.length, 1);
    const redirected = executions[0].replace(mint(recipient).slice(2), mint(payer.address).slice(2)) as Hex;
    assert.notEqual(redirected, executions[0]);
    const altered = await payer.signTransaction({
      ...fees, type: "eip7702", chainId: 1, nonce: 3, to: contracts.DelegationManager,
      authorizationList: tx.authorizationList,
      data: encodeFunctionData({ abi: redemptionAbi, functionName: "redeemDelegations", args: [contexts, modes, [redirected]] }),
    });
    assert.equal(await submit(altered), "reverted");
    await client.revert({ id: mintCase });
    const validMint = await client.snapshot();
    assert.equal(await submit(original), "success");
    assert.equal(await client.readContract({ abi, address: erc20, functionName: "balanceOf", args: [recipient] }), 2n);
    await client.revert({ id: validMint });
    // A contract that accepts ETH but lacks NFT receiver hooks must roll back the entire batch.
    const recipientCase = await client.snapshot();
    await client.setCode({ address: recipient, bytecode: "0x00" });
    assert.equal(await submit(raw), "reverted");
    assert.equal(await client.getBalance({ address: recipient }), 0n);
    await client.revert({ id: recipientCase });
    const acceptingCase = await client.snapshot();
    const receiver = ("0x" + JSON.parse(output).contracts["tests/rescue/Assets.sol:Receiver"]["bin-runtime"]) as Hex;
    await client.setCode({ address: recipient, bytecode: receiver });
    assert.equal(await submit(raw), "success");
    assert.equal(await client.getBalance({ address: recipient }), 123n);
    assert.equal(await client.readContract({ abi, address: erc721, functionName: "ownerOf", args: [1n] }), recipient);
    assert.equal(await client.readContract({ abi, address: erc1155, functionName: "balanceOf", args: [recipient, 7n] }), 4n);
    await client.revert({ id: acceptingCase });
    // The account has no gas or tokens until the first call. Both operations
    // must execute under the source identity while the separate payer pays gas.
    const claimCase = await client.snapshot();
    const reward = fresh().address;
    const collectible = fresh().address, edition = fresh().address;
    const tokens = [reward, collectible, edition];
    for (const address of tokens) await client.setCode({ address, bytecode });
    await client.setBalance({ address: source.address, value: 0n });
    const rewards: Holding[] = [
      { kind: "erc20", token: reward, id: "0", amount: "2" },
      { kind: "erc721", token: collectible, id: "1", amount: "1" },
      { kind: "erc721", token: collectible, id: "2", amount: "1" },
      { kind: "erc1155", token: edition, id: "7", amount: "3" },
    ];
    const claim = await signRescue(source, payer, {
      ...fees,
      recipient,
      sourceNonce: 0,
      payerNonce: 3,
      expires: Number((await client.getBlock()).timestamp) + 90,
      assets: rewards,
      calls: [
        ...tokens.map(to => ({ to, value: 0n, data: mint(source.address) })),
        ...rewards.map(asset => transfer(source.address, recipient, asset)),
      ],
    });
    assert.equal(await submit(claim), "success");
    assert.equal(
      await client.readContract({ abi, address: reward, functionName: "balanceOf", args: [recipient] }),
      2n,
    );
    assert.equal(
      await client.readContract({ abi, address: reward, functionName: "balanceOf", args: [source.address] }),
      0n,
    );
    for (const id of [1n, 2n])
      assert.equal(await client.readContract({ abi, address: collectible, functionName: "ownerOf", args: [id] }), recipient);
    assert.equal(await client.readContract({ abi, address: edition, functionName: "balanceOf", args: [recipient, 7n] }), 3n);
    assert.equal(await client.readContract({ abi, address: edition, functionName: "balanceOf", args: [source.address, 7n] }), 1n);
    await client.revert({ id: claimCase });
    const expired = await client.snapshot();
    await client.increaseTime({ seconds: 120 });
    assert.equal(await submit(raw), "reverted");
    assert.equal(await client.getBalance({ address: source.address }), 123n);
    assert.equal(await client.getBalance({ address: recipient }), 0n);
    await client.revert({ id: expired });
    const samePayer = await client.snapshot();
    const toPayer = await signRescue(source, payer, {
      ...fees,
      recipient: payer.address,
      sourceNonce: 0,
      payerNonce: 3,
      expires: Number((await client.getBlock()).timestamp) + 90,
      assets: [assets[0]],
    });
    assert.equal(await submit(toPayer), "success");
    assert.equal(await client.getBalance({ address: source.address }), 0n);
    await client.revert({ id: samePayer });
    const revertCase = await client.snapshot();
    const partial = await signRescue(source, payer, {
      ...fees,
      recipient,
      sourceNonce: 0,
      payerNonce: 3,
      expires: Number((await client.getBlock()).timestamp) + 100,
      assets: [assets[0], { ...assets[1], amount: "1" }],
    });
    assert.equal(await submit(partial), "reverted");
    assert.equal(await client.getBalance({ address: recipient }), 0n);
    assert.equal(
      await client.getCode({ address: source.address }),
      "0xef0100" + contracts.EIP7702StatelessDeleGatorImpl.slice(2).toLowerCase(),
    );
    await client.revert({ id: revertCase });
    const snapshot = await client.snapshot();
    await client.setNonce({ address: source.address, nonce: 1 });
    assert.equal(await submit(raw), "reverted");
    assert.equal(await client.getCode({ address: source.address }), hostile.toLowerCase());
    await client.revert({ id: snapshot });
    assert.equal(await submit(raw), "success");
    assert.equal(await client.getBalance({ address: recipient }), 123n);
    assert.equal(await client.getBalance({ address: source.address }), 0n);
    await client.setBalance({ address: source.address, value: 123n });
    assert.equal(
      await client.readContract({ abi, address: erc20, functionName: "balanceOf", args: [recipient] }),
      2n,
    );
    assert.equal(
      await client.readContract({ abi, address: erc1155, functionName: "balanceOf", args: [recipient, 7n] }),
      4n,
    );
    for (const id of [1n, 2n])
      assert.equal(
        await client.readContract({ abi, address: erc721, functionName: "ownerOf", args: [id] }),
        recipient,
      );
    const replay = await payer.signTransaction({
      ...fees,
      type: "eip1559",
      chainId: 1,
      nonce: 4,
      to: contracts.DelegationManager,
      data: parseTransaction(raw).data,
    });
    assert.equal(await submit(replay), "reverted");
  },
);
