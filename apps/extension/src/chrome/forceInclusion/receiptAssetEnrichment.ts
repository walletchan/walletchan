import { getRpcUrl } from "../transactions/rpcConfig";
import { getTxById } from "../txHistoryStorage";
import { isHistoryOuterGasPayer } from "../history/nativeGasPayerPolicy";
import { getUserOperationTokenFeeFromReceipt } from "../feePayment/userOperationEvent";

export async function startReceiptAssetChangeExtraction(
  txId: string,
  txHash: string,
  chainId: number,
  receipt?: any,
  rpcUrlOverride?: string,
  feePaymentPaymaster?: string,
  settlement?: "verified",
): Promise<void> {
  try {
    const rpcUrl = rpcUrlOverride ?? (await getRpcUrl(chainId));
    if (!rpcUrl) return;
    const tx = await getTxById(txId);
    const sender = tx?.tx?.from;
    if (!tx || !sender) return;
    const sponsoredFee = receipt && tx?.userOperationHash && tx.erc20FeePayment
      ? getUserOperationTokenFeeFromReceipt(
          receipt,
          tx.userOperationHash,
          sender,
          tx.erc20FeePayment.token,
        )
      : null;
    const { extractAssetChangesWhenReceiptAvailable, extractAssetChangesFromReceipt } = await import(
      "../receiptEnrichment"
    );
    const args = {
      txId,
      txHash,
      chainId,
      userAddress: sender,
      receipt,
      rpcUrl,
      payerForGas: isHistoryOuterGasPayer(tx),
      ...(feePaymentPaymaster && tx?.erc20FeePayment
        ? {
            feePayment: {
              token: tx.erc20FeePayment.token,
              paymaster: feePaymentPaymaster,
              amountWei: sponsoredFee?.amountWei,
            },
          }
        : {}),
    };
    // Only the successful receipt finalizer has already checked the sealed block.
    if (settlement === "verified" && receipt && rpcUrlOverride) {
      await extractAssetChangesFromReceipt(args);
    } else {
      await extractAssetChangesWhenReceiptAvailable(args);
    }
  } catch (error) {
    console.warn("[receipt] asset-changes extraction failed", error);
  }
}

/** Enriches flows whose status and bundle mirrors have separate owners. */
export async function applyErc20FeeReceiptEnrichment(
  txId: string,
  txHash: string,
  chainId: number,
  receipt: any,
  paymaster: string,
): Promise<void> {
  try {
    const tx = await getTxById(txId);
    if (tx?.status === "success" && tx.bridge && tx.swapMeta?.tankFunding) {
      const { maybeStartBridgePolling } = await import("../bridgeStatusPoller");
      await maybeStartBridgePolling(txId);
    }
  } catch (error) {
    console.warn("[receipt] bridge tracking failed", error);
  }
  void startReceiptAssetChangeExtraction(
    txId,
    txHash,
    chainId,
    receipt,
    undefined,
    paymaster,
  );
}
