import { scheduleWithdrawalRecovery, withdrawalProof } from "./withdrawalRecovery";
import { clearTankBalance } from "./balance";
import { tankBusy } from "./refillJournal";
import { formatUnits } from "viem";
import { USDC_LOGO_URL } from "@/constants/externalUrls";
import { pollFeePaymentReceipt } from "../feePayment/execution";
import { submitUserOperationRecoverably } from "../feePayment/submission";
import { withStorageLock } from "../storageLock";
import { addTxToHistory, updateTxInHistory } from "../txHistoryStorage";
import { BASE, USDC, withdrawalCall } from "./policy";
import { assertLiveReview, assertTank, signReviewedWithdrawal } from "./snapshot";
import { withdrawalClient, withdrawalState, type Review } from "./review";

export const PREFIX = "tank-withdrawal:";

export async function executeWithdrawal(review: Review) {
  const { tank, amount, recipient, prepared } = review;
  const sender = tank.address;
  return withStorageLock(PREFIX + sender, async () => {
    if (await tankBusy(sender)) throw Error("Refill in progress");
    assertLiveReview(review);
    const current = await withdrawalState(tank);
    if (current.balance !== review.balance || current.allowance !== review.allowance ||
        current.chain.rpcUrl !== review.rpcUrl || current.eoaNonce !== review.eoaNonce ||
        current.needsAuthorization !== review.needsAuthorization ||
        current.userOperationNonce !== prepared.userOperation.nonce)
      throw new Error("Withdrawal state changed");
    const userOperation = await signReviewedWithdrawal(review);
    await assertTank(tank);
    assertLiveReview(review);
    const txId = PREFIX + review.id;
    await addTxToHistory({
      id: txId, chainId: BASE, chainName: "Base", status: "processing", createdAt: Date.now(),
      tx: { from: sender, chainId: BASE, value: "0x0", ...withdrawalCall(recipient, amount) },
      functionName: "transfer", origin: "WalletChan", favicon: null,
      transferMeta: { recipient, amount: formatUnits(amount, 6), symbol: "USDC", tokenLogo: USDC_LOGO_URL },
      erc20FeePayment: { token: USDC.toLowerCase() },
    });
    clearTankBalance();
    const submission = await submitUserOperationRecoverably({
      client: withdrawalClient(), userOperation,
      record: { version: 1, family: "transaction", txId, sender, chainId: BASE, withdrawal: withdrawalProof(userOperation) },
      beforeBroadcast: async () => {
        await scheduleWithdrawalRecovery();
        await assertTank(tank);
        return () => assertLiveReview(review);
      },
    }).catch(async error => {
      await updateTxInHistory(txId, { status: "failed", error: "Withdrawal not sent" });
      throw error;
    });
    // A post-send UI/history failure must never be interpreted as a rejection.
    await updateTxInHistory(txId, {
      status: "pending", userOperationHash: submission.userOperationHash,
      broadcastUncertain: submission.outcomeUnknown,
    }).catch(() => {});
    void pollFeePaymentReceipt(txId, BASE, sender, submission.userOperationHash).catch(() => {
      // The existing pending UserOperation journal resumes receipt checks.
    });
    return { success: true, txId };
  });
}
