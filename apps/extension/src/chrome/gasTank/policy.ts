import type { Address } from "../feePayment/pimlicoTypes";
import { BASE_USDC_ADDRESS } from "@walletchan/shared/contracts";
import { encodeFunctionData, erc20Abi, getAddress, isAddress, zeroAddress } from "viem";
import { createTokenApprovalCall, createTokenApprovalResetCall, getMaxTokenCost } from "../feePayment/paymaster";
import { MAX_USDC_GAS_COST, type PreparedTokenUserOperation } from "../feePayment/prepareUserOperation";
import { encodeMetaMaskDeleGatorCalls, type FeePaymentCall } from "../feePayment/userOperation";

export const BASE = 8453;
export const USDC = BASE_USDC_ADDRESS;
export const PAYMASTER = "0x777777777777AeC03fd955926DbF81597e66834C";

export function withdrawalRecipient(value: unknown, sender: Address) {
  if (typeof value !== "string" || !isAddress(value) ||
      [zeroAddress, sender, USDC].some(address => address.toLowerCase() === value.toLowerCase()))
    throw new Error("Choose a different recipient on Base.");
  return getAddress(value) as Address;
}

export function withdrawalCall(recipient: Address, amount: bigint) {
  return { to: USDC as Address, data: encodeFunctionData({
    abi: erc20Abi, functionName: "transfer", args: [recipient, amount],
  }) };
}

// Reconstruct the only allowed batch independently of the provider response.
export function verifyWithdrawal(sender: Address, recipient: Address, amount: bigint,
  balance: bigint, allowance: bigint, prepared: PreparedTokenUserOperation) {
  withdrawalRecipient(recipient, sender);
  verifyTankBatch(sender, amount, balance, allowance, prepared, [withdrawalCall(recipient, amount)], MAX_USDC_GAS_COST);
}

export function verifyTankBatch(sender: Address, amount: bigint, balance: bigint, allowance: bigint,
  prepared: PreparedTokenUserOperation, calls: FeePaymentCall[], cap: bigint) {
  const { userOperation: op, quote, approvalAmount, maximumTokenCost: fee } = prepared;
  if (amount <= 0n || fee <= 0n || fee > cap || amount + fee > balance ||
      quote.token.toLowerCase() !== USDC.toLowerCase() ||
      quote.paymaster.toLowerCase() !== PAYMASTER.toLowerCase() ||
      op.paymaster?.toLowerCase() !== PAYMASTER.toLowerCase() ||
      op.sender !== sender || op.factory || op.factoryData || getMaxTokenCost(op, quote) !== fee)
    throw new Error("Invalid withdrawal or fee.");
  if (approvalAmount !== null) {
    if (approvalAmount < fee || approvalAmount > cap) throw new Error("Invalid fee allowance.");
    calls.unshift(createTokenApprovalCall(USDC, quote.paymaster, approvalAmount));
    if (allowance > 0n) calls.unshift(createTokenApprovalResetCall(USDC, quote.paymaster));
  } else if (allowance < fee) {
    throw new Error("Insufficient fee allowance.");
  }
  if (op.callData !== encodeMetaMaskDeleGatorCalls(sender, calls))
    throw new Error("Withdrawal calls changed.");
}

export async function priceWithdrawal<T extends { maximumTokenCost: bigint }>(
  balance: bigint, requested: unknown, estimate: (amount: bigint) => Promise<{ maximumTokenCost: bigint; finalize: (exact: bigint) => Promise<T> }>,
) {
  const max = requested === "max";
  if (!max && (typeof requested !== "string" || !/^[1-9]\d{0,77}$/.test(requested)))
    throw new Error("Invalid USDC amount.");
  let amount = max ? 1n : BigInt(requested as string);
  if (amount >= balance) throw new Error("Leave enough USDC for gas.");
  const probe = await estimate(amount);
  // The dummy approval can cost more than the real one. Try to reclaim
  // that difference once, then only reduce the transfer if gas rises.
  if (max && probe.maximumTokenCost < balance) amount = balance - probe.maximumTokenCost;
  for (let i = 0; i < 3; i++) {
    const prepared = await probe.finalize(amount);
    const available = balance - prepared.maximumTokenCost;
    if (available <= 0n || (!max && amount > available)) break;
    if (!max || amount === available || (i > 0 && amount < available)) return { amount, prepared };
    amount = available;
  }
  throw new Error("Insufficient USDC for the withdrawal and fee.");
}
