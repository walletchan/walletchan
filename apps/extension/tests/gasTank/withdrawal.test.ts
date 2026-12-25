import { tankKey } from "../../src/chrome/gasTank/registry";
import assert from "node:assert/strict";
import test from "node:test";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { recoverTypedDataAddress, toHex } from "viem";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";

test("withdrawal pins the exact transfer, authority and fee before one recoverable broadcast", async t => {
  const rpcUrl = "https://base.example";
  const harness = createChromeStorageHarness({
    sync: { activeAccountId: "a", autoLockTimeout: 60000, networksInfo: { Base: { chainId: 8453, rpcUrl } } },
    local: { accounts: [{ id: "a", type: "seedPhrase", seedGroupId: "s", derivationIndex: 0,
      address: "0x9858effd232b4033e47d90003d41ec34ecaeda94" }], seedGroups: [{ id: "s", accountCount: 1 }] },
  });
  Object.assign(globalThis, { indexedDB: new IDBFactory(), IDBKeyRange });
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; harness.restore(); });
  const { handleWithdrawal } = await import("../../src/chrome/gasTank/handlers");
  const { PAYMASTER, USDC, priceWithdrawal, withdrawalRecipient } = await import("../../src/chrome/gasTank/policy");
  const { WALLETCHAN_PIMLICO_PROXY_BASE } = await import("../../src/constants/externalUrls");
  const { getUserOperationTypedData } = await import("../../src/chrome/feePayment/userOperation");
  const { getPackedUserOperationHash } = await import("../../src/chrome/feePayment/submission");
  const cache = await import("../../src/chrome/sessionCache");
  const vault = await import("../../src/chrome/mnemonicStorage");
  const { deriveGasTankAddress } = await import("../../src/chrome/gasTank/identity");
  const { selectTankSeed } = await import("../../src/chrome/gasTank/selection");
  const tank = deriveGasTankAddress("abandon ".repeat(11) + "about", 2);
  const recipient = "0x74Ec2c8A6094bD732f5Ae413fd804B7558c329bE";
  const password = "synthetic-master";
  await vault.storeMnemonic("s", "abandon ".repeat(11) + "about", { kind: "password", password });
  cache.setCachedPasswordType("master");
  cache.setCachedPasswordDirect(password);
  await selectTankSeed({action:"restore",seedGroupId:"s",index:2});
  t.after(() => cache.clearInMemoryAuthCache());
  const price = { maxFeePerGas: "0x2", maxPriorityFeePerGas: "0x1" };
  const expiry = Math.floor(Date.now()/1000)+600;
  const paymaster = { paymaster: PAYMASTER, paymasterData: "0x0200"+expiry.toString(16).padStart(12,"0")+"000000000000",
    paymasterVerificationGasLimit: "0x20", paymasterPostOpGasLimit: "0x30" };
  let nonce = "0x0", balance = 10000000n, broadcasts = 0;
  const { WALLETCHAN_OFFICIAL_DELEGATION_CODE } = await import("../../src/chrome/feePayment/constants");
  let code = "0x", allowance = 0n;
  let sent: any;
  const methods: string[] = [];
  const pimlico = () => methods.filter(m => /^(pimlico_|pm_|eth_estimateUserOperationGas)/.test(m));
  let rejectEstimate = false;
  let callGasLimit = "0x100";
  const now = Date.now;
  let clock = now();
  Date.now = () => clock;
  t.after(() => { Date.now = now; });
  globalThis.fetch = async (url, init) => {
    assert.ok(new URL(String(url)).origin === rpcUrl || String(url) === WALLETCHAN_PIMLICO_PROXY_BASE + "/8453");
    const { id, method, params } = JSON.parse(String(init?.body));
    methods.push(method);
    const reply = (result: unknown) => Response.json({ jsonrpc: "2.0", id, result });
    switch (method) {
      case "eth_getBlockByNumber":
        assert.equal(params[0],"finalized");
        return reply({number:"0x567",timestamp:toHex(expiry+1)});
      case "eth_getCode": return reply(code);
      case "eth_chainId": return reply("0x2105");
      case "eth_getTransactionCount": return reply(nonce);
      case "eth_call": return reply(toHex(params[0].data.startsWith("0x70a08231") ? balance :
        params[0].data.startsWith("0xdd62ed3e") ? allowance : 0n, { size: 32 }));
      case "pimlico_getTokenQuotes": return reply({ quotes: [{
        token: USDC, paymaster: PAYMASTER, postOpGas: "0x64", exchangeRate: "0xde0b6b3a7640000",
        exchangeRateNativeToUsd: "0x1", balanceSlot: "0x9", allowanceSlot: "0xa",
      }] });
      case "pimlico_getUserOperationGasPrice": return reply({ standard: price, slow: price, fast: price });
      case "pm_getPaymasterData":
      case "pm_getPaymasterStubData": return reply(paymaster);
      case "eth_estimateUserOperationGas":
        if (rejectEstimate) {
          rejectEstimate = false;
          return Response.json({ id, jsonrpc: "2.0", error: { code: -32500, message: "AA33 reverted" } });
        }
        return reply({ callGasLimit, verificationGasLimit: "0x200", preVerificationGas: "0x300" });
      case "eth_sendUserOperation":
        broadcasts++;
        sent = params[0];
        return reply(getPackedUserOperationHash(sent, 8453));
      case "eth_getUserOperationReceipt": return Response.json({ error: { message: "offline" }, id, jsonrpc: "2.0" });
      default: throw Error("Unexpected method " + method);
    }
  };
  for (const bad of [tank, USDC, "", "0x" + "0".repeat(40)]) assert.throws(() => withdrawalRecipient(bad, tank));
  const simulate = (cost: bigint, final: bigint) => async () => ({
    maximumTokenCost: cost, finalize: async (amount: bigint) => ({ maximumTokenCost: final, amount }),
  });
  for (const amount of ["0", "-1", "1.1", "100", "101", "1e1", 5]) {
    await assert.rejects(priceWithdrawal(100n, amount, simulate(1n, 1n)));
  }
  for (const cost of [10n, 12n, 20n, 101n]) {
    const result = await priceWithdrawal(100n, "max", simulate(cost, 12n));
    assert.equal(result.amount, 88n);
    assert.equal(result.prepared.amount, result.amount);
  }
  await assert.rejects(priceWithdrawal(100n, "90", simulate(10n, 12n)));
  await assert.rejects(handleWithdrawal({accountId:"a", action:"quote", tankId:"other",recipient,amount:"max"}), /Seed changed/);
  const quote = () => handleWithdrawal({ accountId: "a", action: "quote", recipient, amount: "max" });
  const confirm = (q: object) => handleWithdrawal({ ...q, action: "confirm", accountId: "a" });
  code = "0xef0100" + recipient.slice(2);
  await assert.rejects(quote(), /delegation/);
  code = WALLETCHAN_OFFICIAL_DELEGATION_CODE;
  allowance = balance;
  clock += 11_000;
  methods.length = 0;
  const repeat = await handleWithdrawal({ accountId: "a", action: "quote", recipient, amount: "1000000" });
  assert.ok("fee" in repeat && !repeat.needsAuthorization && repeat.approval === null);
  assert.equal(pimlico().length, 5);
  methods.length = 0;
  const edited = await handleWithdrawal({ accountId: "a", action: "quote", recipient, amount: "2000000" });
  assert.ok("amount" in edited && edited.amount === "2000000");
  assert.deepEqual(pimlico(), ["pm_getPaymasterStubData", "eth_estimateUserOperationGas", "pm_getPaymasterData"]);
  assert.equal(edited.expiresAt, repeat.expiresAt);
  code = "0x";
  await assert.rejects(confirm(repeat), /changed/);
  allowance = 1n;
  rejectEstimate = true;
  const recovered = await handleWithdrawal({ accountId: "a", action: "quote", recipient, amount: "1000000" });
  assert.ok("approval" in recovered && recovered.approval);
  const reset = await quote();
  assert.ok("approval" in reset && reset.approval);
  allowance = 0n;
  await assert.rejects(confirm(reset), /changed/);
  const expired = await quote();
  clock += 46_000;
  assert.equal((await confirm(expired)).success, false);
  const stale = await quote();
  nonce = "0x1";
  await assert.rejects(confirm(stale), /changed/);
  nonce = "0x0";
  const changed = await quote();
  balance--;
  await assert.rejects(confirm(changed), /changed/);
  clock += 11_000;
  methods.length = 0;
  const cold = await quote();
  assert.equal(pimlico().length, 7);
  for (const method of ["pimlico_getTokenQuotes", "pimlico_getUserOperationGasPrice", "pm_getPaymasterData"])
    assert.equal(methods.filter(m => m === method).length, 1, method);
  assert.equal(methods.filter(m => m === "eth_estimateUserOperationGas").length, 2);

  methods.length = 0;
  const warm = await quote();
  assert.equal(pimlico().length, 3);
  assert.ok("fee" in warm && "fee" in cold && warm.fee === cold.fee && warm.amount === cold.amount);
  methods.length = 0;
  callGasLimit = "0x110";
  const q = await quote();
  assert.equal(methods.filter(m => m === "eth_estimateUserOperationGas").length, 2);
  assert.ok("fee" in q && q.needsAuthorization && BigInt(q.fee) > BigInt(warm.fee));
  assert.equal(q.approval, q.fee);
  assert.equal(BigInt(q.amount) + BigInt(q.fee), balance);
  for (const substitute of [{ approval: "0" }, { fee: "0" }, { amount: "1" }, { recipient: tank }, { needsAuthorization: false }])
    assert.equal((await confirm({ ...q, ...substitute })).success, false);
  assert.equal(broadcasts, 0);
  const results = await Promise.all([confirm(q), confirm(q)]);
  assert.equal(results.filter(r => r.success).length, 1);
  assert.equal(broadcasts, 1);
  assert.equal(sent.sender, tank);
  assert.equal(await recoverTypedDataAddress({ ...getUserOperationTypedData(sent, 8453), signature: sent.signature }), tank);
  assert.equal(sent.eip7702Auth.chainId, "0x2105");
  assert.ok(sent.callData.includes(recipient.toLowerCase().slice(2)));
  assert.ok(!sent.callData.includes("f".repeat(64)));
  await assert.rejects(quote(), /pending/);
  const history = await handleWithdrawal({ accountId: "a", action: "history", tankId:tankKey({group:"s",index:2}) });
  assert.ok("rows" in history && history.rows?.[0].recipient === recipient);
  assert.equal(history.rows[0].status, "pending");
  const {resumePendingFeePaymentOperations}=await import("../../src/chrome/feePayment/recovery");
  const {getPendingUserOperations}=await import("../../src/chrome/feePayment/pendingOperations");
  const [record] = await getPendingUserOperations();
  assert.equal(record.withdrawal?.validUntil,expiry);
  // Simulate closing the browser after dispatch but before the pending row is written.
  const {cleanupStaleProcessingTxs,updateTxInHistory,getTxById} = await import("../../src/chrome/txHistoryStorage");
  await updateTxInHistory(record.txId,{status:"processing",userOperationHash:undefined,createdAt:clock-310000});
  await cleanupStaleProcessingTxs();
  const restored = await getTxById(record.txId);
  assert.equal(restored?.status,"pending");
  assert.equal(restored?.userOperationHash,record.userOperationHash);
  assert.equal(restored?.broadcastUncertain,true);
  // A stale startup sweep must not regress a newer journal or receipt update.
  await updateTxInHistory(record.txId,{status:"failed"},"processing");
  assert.equal((await getTxById(record.txId))?.status,"pending");
  await resumePendingFeePaymentOperations(true);
  assert.equal((await getPendingUserOperations()).length,1);
  clock=(expiry+10)*1000;
  await resumePendingFeePaymentOperations(true);
  assert.deepEqual(await getPendingUserOperations(),[]);
  assert.equal((await getTxById(record.txId))?.error,"Withdrawal expired before execution");
  const after=await handleWithdrawal({accountId:"a",action:"history",tankId:tankKey({group:"s",index:2})});
  assert.ok("rows" in after && after.rows?.[0].status==="failed");
  assert.equal(broadcasts,1);
});
