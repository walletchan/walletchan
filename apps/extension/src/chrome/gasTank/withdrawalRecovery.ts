import { parseAbi, toHex } from "viem";
import { ENTRY_POINT_V07 } from "../feePayment/constants";
import type { PendingUserOperation } from "../feePayment/pendingOperations";
import type { PackedUserOperationV07, UserOperationReceipt } from "../feePayment/pimlicoTypes";
import { USER_OPERATION_EVENT_ABI } from "../feePayment/userOperationEvent";
import { getGasClient } from "../gas/client";
import { BASE, PAYMASTER } from "./policy";

import { WITHDRAWAL_ALARM } from "./refillKey";

export function scheduleWithdrawalRecovery() {
  return chrome.alarms?.create(WITHDRAWAL_ALARM,{periodInMinutes: 1});
}

// Base SingletonPaymasterV7, BaseSingletonPaymaster._parseErc20Config:
// mode + bundler flag, configuration flags, uint48 validUntil (0 = unlimited).
export function withdrawalProof(op: PackedUserOperationV07) {
  const data = op.paymasterData;
  if (op.paymaster?.toLowerCase() !== PAYMASTER.toLowerCase() ||
      !data || !/^0x0[23][0-9a-f]{14,}$/i.test(data)) return;
  const validUntil = Number.parseInt(data.slice(6,18),16);
  if (!validUntil || validUntil >= 2 ** 47) return;
  return { validUntil, nonce: op.nonce };
}

const nonceAbi = parseAbi(["function getNonce(address,uint192) view returns (uint256)"]);

// No local timeout or missing bundler result establishes non-execution.
export async function resolveWithdrawal(record: PendingUserOperation,
  client = () => getGasClient(BASE)): Promise<"unused" | "superseded" | UserOperationReceipt | undefined> {
  const proof = record.withdrawal;
  if (!proof || record.family !== "transaction" || record.chainId !== BASE ||
      !record.txId.startsWith("tank-withdrawal:") || Date.now() <= proof.validUntil * 1000) return;
  return resolveFinalizedOperation(record,proof,client);
}

// Shared receipt discovery only. A refill uses the signed Permit2 deadline,
// never an absent bundler response, as its threshold for checking finality.
export async function resolveFinalizedOperation(
  record: Pick<PendingUserOperation,"sender" | "userOperationHash">,
  proof: NonNullable<PendingUserOperation["withdrawal"]>,
  client = () => getGasClient(BASE),
): Promise<"unused" | "superseded" | UserOperationReceipt | undefined> {
  const rpc = await client();
  if (!rpc || await rpc.getChainId() !== BASE) return;
  const block = await rpc.getBlock({blockTag:"finalized"});
  if (typeof block.number !== "bigint" || typeof block.timestamp !== "bigint" ||
      block.timestamp <= BigInt(proof.validUntil)) return;
  const nonce = BigInt(proof.nonce);
  const read = (blockNumber: bigint) => rpc.readContract({address: ENTRY_POINT_V07,
    abi:nonceAbi, functionName:"getNonce", args:[record.sender, nonce >> 64n], blockNumber});
  const current = await read(block.number);
  if (current === nonce) return "unused";
  if (current < nonce) return;

  // A missing Pimlico receipt can also mean the operation actually landed.
  // Locate the exact finalized nonce transition, even after a long shutdown.
  let high = block.number;
  let span = 128n;
  let low = high > span ? high - span : 0n;
  while (await read(low) > nonce) {
    if (!low) return;
    high = low;
    span *= 2n;
    low = high > span ? high - span : 0n;
  }
  while (low + 1n < high) {
    const mid = (high + low) / 2n;
    if (await read(mid) > nonce) high = mid;
    else low = mid;
  }
  const logs = await rpc.getLogs({address:ENTRY_POINT_V07, event:USER_OPERATION_EVENT_ABI[0],
    args:{sender:record.sender}, fromBlock:high, toBlock:high, strict:true});
  const event = logs.find(log => !log.removed && log.args.nonce === nonce);
  if (!event?.transactionHash || event.blockNumber !== high) return;
  if (event.args.userOpHash.toLowerCase() !== record.userOperationHash.toLowerCase()) return "superseded";
  // The caller verifies this against the transaction receipt like a bundler response.
  return {userOpHash:record.userOperationHash, sender:record.sender, nonce:proof.nonce,
    actualGasCost:toHex(event.args.actualGasCost), actualGasUsed:toHex(event.args.actualGasUsed),
    success:event.args.success, receipt:{transactionHash:event.transactionHash}};
}
