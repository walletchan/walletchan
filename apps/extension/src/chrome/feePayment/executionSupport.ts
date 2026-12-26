import { WALLETCHAN_PIMLICO_PROXY_BASE } from "@/constants/externalUrls";
import { getFeeTokenAllowance, getFeeTokenBalance } from "./chainState";
import { PimlicoClient } from "./pimlicoClient";
import type { Address, Eip7702Authorization, Hex } from "./pimlicoTypes";
import type { PreparedFeePaymentQuote } from "./quotes";
import { verifyUserOperationReceiptOnchain } from "./receiptValidation";

export async function waitForVerifiedReceipt(
  chainId: number,
  sender: Address,
  userOperationHash: Hex,
) {
  const client = new PimlicoClient(`${WALLETCHAN_PIMLICO_PROXY_BASE}/${chainId}`, chainId);
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const bundlerReceipt = await client.getUserOperationReceipt(userOperationHash);
    if (bundlerReceipt) {
      const verified = await verifyUserOperationReceiptOnchain({
        chainId, sender, userOperationHash, bundlerReceipt,
      });
      if (verified) return verified;
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  return null;
}

export async function prepareQuotedOperation(
  client: Parameters<typeof getFeeTokenAllowance>[0],
  { token, prepared }: PreparedFeePaymentQuote,
  sender: Address,
  eip7702Auth: Eip7702Authorization | undefined,
) {
  if (!prepared.approvalAdded) {
    const allowance = await getFeeTokenAllowance(client, token.address, sender, prepared.quote.paymaster);
    if (allowance < prepared.maximumTokenCost) {
      throw new Error(`${token.symbol} allowance changed; refresh the gas quote`);
    }
  }
  if (await getFeeTokenBalance(client, token.address, sender) < prepared.maximumTokenCost) {
    throw new Error(`Insufficient ${token.symbol} balance for the maximum gas charge`);
  }
  return { ...prepared.userOperation, eip7702Auth };
}
