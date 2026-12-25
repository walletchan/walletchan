import { getGasClient } from "../gas/client";
import { formatUnits, parseUnits, type TransactionReceipt } from "viem";
import type { Address, Hex } from "../feePayment/pimlicoTypes";
import { createDummyFeePaymentAuthorization } from "../feePayment/authorization";
import { getTokenGasPricing, prepareTokenUserOperation } from "../feePayment/prepareUserOperation";
import { verifyUserOperationReceiptOnchain, type VerifiedUserOperationReceipt } from "../feePayment/receiptValidation";
import { getPackedUserOperationHash, submitUserOperationRecoverably } from "../feePayment/submission";
import { removePendingUserOperation } from "../feePayment/pendingOperations";
import { getTxById, updateTxInHistory } from "../txHistoryStorage";
import { baseGasCap, verifyBaseQuote } from "./baseQuote";
import { tankCredit } from "./fundingProof";
import { BASE, PAYMASTER, USDC } from "./policy";
import { refillKey } from "./refillKey";
import { resolveFinalizedOperation } from "./withdrawalRecovery";
import { observations } from "./refillJournal";
import type { RefillReview } from "./refillReview";
import { withdrawalClient, withdrawalState, type Review } from "./review";
import { signReviewedWithdrawal } from "./snapshot";

export type BaseReview = Omit<Review,"id"|"recipient"> & Pick<RefillReview,"intent"|"raw"> & {basePermit: Hex};

export function basePricing() {
  return getTokenGasPricing(withdrawalClient(), USDC);
}

export async function prepareBaseRefill(q: RefillReview, basePermit: Hex,
  state: Awaited<ReturnType<typeof withdrawalState>>, pricing: Awaited<ReturnType<typeof basePricing>>) {
  const { tank, raw, intent, expiresAt } = q;
  const { calls, amount } = verifyBaseQuote(raw,intent);
  const { balance, allowance, needsAuthorization, eoaNonce } = state;
  if (balance < amount + baseGasCap || Date.now() >= expiresAt) throw Error("Refresh refill");
  const client = withdrawalClient();
  const prepared = await prepareTokenUserOperation(client,{
    sender:tank.address, nonce:state.userOperationNonce, token:USDC, currentAllowance:allowance, pricing,
    calls:calls(basePermit), maximumGasCost:baseGasCap,
    validateFinalGas:op => client.estimateUserOperationGas(op),
    eip7702Auth:needsAuthorization ? createDummyFeePaymentAuthorization({chainId:BASE,currentEoaNonce:eoaNonce!}) : undefined,
  });
  const current = await withdrawalState(tank);
  if (current.chain.rpcUrl !== state.chain.rpcUrl || current.balance !== balance || current.allowance !== allowance ||
      current.needsAuthorization !== needsAuthorization || current.eoaNonce !== eoaNonce ||
      current.userOperationNonce !== state.userOperationNonce) throw Error("Base state changed");
  const userOperation = await signReviewedWithdrawal({tank, raw, intent, expiresAt, basePermit, amount, balance,
    allowance, prepared, needsAuthorization, eoaNonce, rpcUrl:state.chain.rpcUrl});
  return {
    nonce:userOperation.nonce, hash:getPackedUserOperationHash(userOperation,BASE), maxFee:prepared.maximumTokenCost,
    submit: (beforeBroadcast: () => Promise<() => void>) => submitUserOperationRecoverably({
      client,userOperation,beforeBroadcast,
      record:{version:1,family:"gasTankRefill",txId:q.pending.id,sender:tank.address,chainId:BASE},
    }),
  };
}

export async function baseStatus(hash:Hex, sender:Address, id:string, nonce?:Hex, validUntil?:number) {
  let bundlerReceipt = await withdrawalClient().getUserOperationReceipt(hash).catch(() => null);
  if (!bundlerReceipt && nonce && validUntil && Date.now() > validUntil * 1000) {
    const result = await resolveFinalizedOperation({sender,userOperationHash:hash},{nonce,validUntil});
    // Permit2 remains authoritative for unused authorizations. Only an exact
    // EntryPoint match supplies a candidate for receipt and debit verification.
    if (typeof result === "object") bundlerReceipt = result;
  }
  if (!bundlerReceipt) return {failed:false};
  // Verify the EntryPoint event and tank debit against the very same RPC receipt.
  const client = await getGasClient(BASE);
  if (!client || await client.getChainId() !== BASE) return {failed:false};
  let debit: TransactionReceipt | undefined;
  const result = await verifyUserOperationReceiptOnchain({
    chainId:BASE, sender, userOperationHash:hash, bundlerReceipt,
    fetchReceipt: async txHash => {
      debit = await client.getTransactionReceipt({hash:txHash as Hex}).catch(() => undefined);
      return debit ? {receipt:debit, rpcUrl:client.transport.url} : null;
    },
  });
  if (!result || result.paymaster.toLowerCase() !== PAYMASTER.toLowerCase()) return {failed:false};
  await removePendingUserOperation(id);
  return {debit,failed:!result.success,source:result.txHash,destination:result.success ? result.txHash : undefined};
}

export async function reconcileBaseHistory(id:string,sender:Address,result:VerifiedUserOperationReceipt) {
  const row = await getTxById(id);
  if (!row || row.status !== "processing" || row.txHash || row.chainId !== BASE || row.gasTank?.tank !== sender ||
      result.paymaster.toLowerCase() !== PAYMASTER.toLowerCase()) return;
  const key = refillKey(sender);
  if ((await chrome.storage.session.get(key))[key]?.pending?.id === id || (await observations())[key]?.id === id) return;
  const meta = row.gasTank;
  const debit = -tankCredit(result.receipt.logs as Parameters<typeof tankCredit>[0],sender);
  const fee = debit - parseUnits(meta.refillUsd,6) - parseUnits(meta.relayFeeUsd,6);
  if (result.success && (fee < 0n || fee > baseGasCap)) throw Error("Unexpected Base debit");
  await updateTxInHistory(id,{status:"failed",completedAt:Date.now(),error:"Request expired",
    gasTank:{...meta,expired:true,stage:result.success ? "paused":"failed",sourceTxHash:result.txHash,
      baseGasUsd:result.success ? formatUnits(fee,6) : undefined,
      destinationTxHash:result.success ? result.txHash : undefined}});
}
