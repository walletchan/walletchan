import { parseEther, parseUnits } from "viem";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { useThemedToast } from "@/hooks/useThemedToast";

export async function prepareSellAmount(
  sellToken: PortfolioToken,
  sellTokenAmount: string,
  fromAddress: string,
  chainId: number,
  toast: ReturnType<typeof useThemedToast>,
): Promise<string | null> {
  let sellAmountWei: string;
  try {
    sellAmountWei =
      sellToken.contractAddress === "native"
        ? parseEther(sellTokenAmount).toString()
        : parseUnits(sellTokenAmount, sellToken.decimals).toString();
  } catch {
    toast({ title: "Invalid amount", status: "error", duration: 3000 });
    return null;
  }

  if (sellToken.contractAddress !== "native") {
    const balanceResponse = await new Promise<{
      success: boolean;
      balance?: string;
    }>((resolve) => {
      chrome.runtime.sendMessage(
        {
          type: "getTokenBalanceWei",
          tokenAddress: sellToken.contractAddress,
          owner: fromAddress,
          chainId,
        },
        resolve,
      );
    });
    if (balanceResponse.success && balanceResponse.balance) {
      const onchainBalance = BigInt(balanceResponse.balance);
      if (BigInt(sellAmountWei) > onchainBalance) {
        sellAmountWei = onchainBalance.toString();
      }
    }
  }

  return sellAmountWei;
}
