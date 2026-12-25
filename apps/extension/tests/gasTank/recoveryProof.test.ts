import assert from "node:assert/strict";
import test from "node:test";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import type { PendingUserOperation } from "../../src/chrome/feePayment/pendingOperations";

test("withdrawal requires finalized expiration and exact nonce evidence", async t => {
  const harness = createChromeStorageHarness();
  t.after(() => harness.restore());
  const {resolveWithdrawal, withdrawalProof} = await import("../../src/chrome/gasTank/withdrawalRecovery");
  const {PAYMASTER} = await import("../../src/chrome/gasTank/policy");
  const op = {paymaster:PAYMASTER,nonce:"0x5",paymasterData:"0x030500006553f100000000000000"} as const;
  const parse = (input:unknown) => withdrawalProof(input as Parameters<typeof withdrawalProof>[0]);
  assert.deepEqual(parse(op),{nonce:"0x5",validUntil:1700000000});
  assert.equal(parse({...op,paymasterData:"0x0200000000000000"}),undefined);
  assert.equal(parse({...op,paymasterData:"0x000000006553f100"}),undefined);
  assert.equal(parse({...op,paymaster:"0x"+"13".repeat(20)}),undefined);
  const record: PendingUserOperation = {family:"transaction",version:1,createdAt:1,chainId:8453,
    txId:"tank-withdrawal:test",userOperationHash:`0x${"a1".repeat(32)}`,sender:`0x${"b2".repeat(20)}`,
    withdrawal:parse(op)};
  let timestamp=1700000000n, current=5n;
  let eventHash=record.userOperationHash;
  const txHash="0x"+"c3".repeat(32);
  const rpc = {
    getChainId: async () => 8453,
    getBlock: async ({blockTag}:any) => { assert.equal(blockTag,"finalized"); return {timestamp,number:2000n}; },
    readContract: async ({blockNumber,args}:any) => {
      assert.deepEqual(args,[record.sender,0n]);
      return blockNumber>=1617n ? current : 5n;
    },
    getLogs: async ({fromBlock,toBlock}:any) => {
      assert.equal(fromBlock,1617n);
      assert.equal(toBlock,fromBlock);
      return [{transactionHash:txHash,blockNumber:fromBlock,args:{userOpHash:eventHash,nonce:5n,
        actualGasCost:100n,actualGasUsed:50n,success:true}}];
    },
  };
  const resolve = () => resolveWithdrawal(record,async () => rpc as any);
  assert.equal(await resolve(),undefined);
  timestamp++;
  assert.equal(await resolve(),"unused");
  current=4n;
  assert.equal(await resolve(),undefined);
  current=6n;
  const landed = await resolve();
  assert.ok(landed && typeof landed === "object" && landed.receipt.transactionHash===txHash);
  eventHash=`0x${"d4".repeat(32)}`;
  assert.equal(await resolve(),"superseded");
  delete record.withdrawal;
  assert.equal(await resolve(),undefined);
});

test("restart completes every pending bundle for the same Gas Tank send only", async t => {
  const hash="0x"+"de".repeat(32);
  const base={status:100,chainId:8453,txHash:hash,atomic:true};
  const harness=createChromeStorageHarness({local:{bundleStatuses:[
    {...base,id:"a"}, {...base,id:"b"}, {...base,id:"done",status:500},
    {...base,id:"other",chainId:1}, {...base,id:"other-hash",txHash:"0x"+"ab".repeat(32)},
    {...base,id:"split",splitMode:true}, {...base,id:"single",txHash:"0x"+"12".repeat(32)},
  ]}});
  t.after(()=>harness.restore());
  const {settleSubmittedBundles,getBundleStatuses}=await import("../../src/chrome/batch/bundleStatusStorage");
  const gasTank={stage:"pending" as const,refillUsd:"0.50",relayFeeUsd:"0.01"};
  const tx={id:"cross-dapp-batch-12:attempt",chainId:8453,txHash:hash,gasTank};
  await settleSubmittedBundles([{...tx,status:"pending"}]);
  assert.equal((await getBundleStatuses())[0].status,100);
  await settleSubmittedBundles([{...tx,status:"success"},{...tx,id:"single",txHash:"0x"+"12".repeat(32),status:"failed"}]);
  assert.deepEqual((await getBundleStatuses()).map(b=>b.status),[200,200,500,100,100,100,500]);
});
