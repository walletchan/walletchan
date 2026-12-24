import { parseEther, parseUnits } from "viem";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import {
  NATIVE_TOKEN_ADDRESS,
  buildApprovalTx,
  type SwapQuoteResponse,
  type TokenInfo,
} from "@/chrome/swapApi";
import type { useThemedToast } from "@/hooks/useThemedToast";
import { BUNGEE_NATIVE_TOKEN, type BungeeQuoteResponse } from "@walletchan/shared/bungee";
import type { PreparedSwapTxEntry } from "./swapViewTypes";
import { getExecutableBridgeRouteSelection } from "./bridgeRouteUtils";
import { reviewedSwapValue } from "./swapValue";
import { buildSwapBatchPlan } from "./swapBatchPlan";
import type {
  PreparedSwapPlan,
  SwapAccountType,
} from "./swapViewTypes";

interface PrepareBridgeSwapOptions {
  sellToken: PortfolioToken;
  buyTokenInfo: TokenInfo;
  buyTokenAddress: string;
  buyTokenLogoURI?: string;
  sellTokenAmount: string;
  fromAddress: string;
  accountId?: string;
  accountType: SwapAccountType;
  sellChainId: number;
  buyChainId: number;
  resolvedBuyChainName: string;
  slippageBps: number;
  deferBatch?: boolean;
  rescueRecipient?: string;
  toast: ReturnType<typeof useThemedToast>;
}

export async function prepareBridgeSwap({
  sellToken,
  buyTokenInfo,
  buyTokenAddress,
  buyTokenLogoURI,
  sellTokenAmount,
  fromAddress,
  accountId,
  accountType,
  sellChainId,
  buyChainId,
  resolvedBuyChainName,
  slippageBps,
  deferBatch,
  rescueRecipient,
  toast,
}: PrepareBridgeSwapOptions): Promise<PreparedSwapPlan | null> {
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
          chainId: sellChainId,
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

  const freshQuote = await new Promise<{
    success: boolean;
    data?: BungeeQuoteResponse & { rescueOutput?: PreparedSwapTxEntry["rescueOutput"]; reviewExpiresAt?: number };
    error?: string;
  }>((resolve) => {
    chrome.runtime.sendMessage(
      {
        type: "fetchBridgeQuote",
        userAddress: fromAddress,
        receiverAddress: rescueRecipient ?? fromAddress,
        ...(rescueRecipient && { rescue: true }),
        originChainId: sellChainId,
        destinationChainId: buyChainId,
        inputToken:
          sellToken.contractAddress === "native"
            ? BUNGEE_NATIVE_TOKEN
            : sellToken.contractAddress,
        outputToken:
          buyTokenAddress.toLowerCase() ===
          NATIVE_TOKEN_ADDRESS.toLowerCase()
            ? BUNGEE_NATIVE_TOKEN
            : buyTokenAddress,
        inputAmount: sellAmountWei,
        slippage: slippageBps / 100,
      },
      resolve,
    );
  });
  const routeSelection = freshQuote.success
    ? getExecutableBridgeRouteSelection(freshQuote.data)
    : null;
  const route = routeSelection?.route;
  if (!freshQuote.success || !route) {
    toast({
      title: "Bridge quote failed",
      description: freshQuote.error || "Could not refresh bridge quote",
      status: "error",
      duration: 3000,
    });
    return null;
  }

  const transactionData = route.txData;
  const approval = route.approvalData ?? null;
  if (!route.quoteId) {
    toast({
      title: "Bridge quote failed",
      description: "Socket did not return a quote id",
      status: "error",
      duration: 3000,
    });
    return null;
  }
  if (!transactionData) {
    toast({
      title: "Bridge build failed",
      description: "Socket did not return bridge transaction data",
      status: "error",
      duration: 3000,
    });
    return null;
  }

  const received = route.output.token;
  if (deferBatch && (
    (received?.chainId && received.chainId !== buyChainId) ||
    (received?.decimals !== undefined && received.decimals !== buyTokenInfo.decimals) ||
    (received?.address && received.address.toLowerCase() !== buyTokenAddress.toLowerCase()) ||
    (transactionData.chainId && transactionData.chainId !== sellChainId) ||
    (approval && (approval.tokenAddress.toLowerCase() !== sellToken.contractAddress.toLowerCase() ||
      BigInt(approval.amount) > BigInt(sellAmountWei)))
  )) throw Error("Bridge approval or network does not match " + sellToken.symbol);
  const transactions: PreparedSwapTxEntry[] = [];
  if (approval && sellToken.contractAddress !== "native") {
    const allowanceResponse = await new Promise<{
      success: boolean;
      allowance?: string;
    }>((resolve) => {
      chrome.runtime.sendMessage(
        {
          type: "checkTokenAllowance",
          tokenAddress: approval.tokenAddress,
          owner: fromAddress,
          spender: approval.spenderAddress,
          chainId: sellChainId,
        },
        resolve,
      );
    });
    const currentAllowance = BigInt(allowanceResponse.allowance || "0");
    const neededAllowance = BigInt(approval.amount);
    if (currentAllowance < neededAllowance) {
      const { data } = buildApprovalTx(
        approval.tokenAddress,
        approval.spenderAddress,
        neededAllowance,
      );
      transactions.push({
        tx: {
          from: fromAddress,
          to: approval.tokenAddress,
          data,
          value: "0x0",
          chainId: sellChainId,
        },
        origin: `Approve ${sellToken.symbol.toUpperCase()} for bridge`,
        favicon: sellToken.logoUrl || null,
        functionName: "approve",
      });
    }
  }

  const swapMeta = {
    sellTokenSymbol: sellToken.symbol,
    sellTokenLogo: sellToken.logoUrl || null,
    buyTokenSymbol: buyTokenInfo.symbol,
    buyTokenLogo: buyTokenLogoURI || null,
  };
  transactions.push({
    tx: {
      from: fromAddress,
      to: transactionData.to,
      data: transactionData.data,
      value: reviewedSwapValue(transactionData.value ?? "0", sellToken.contractAddress, sellAmountWei, "bridge"),
      chainId: sellChainId,
    },
    origin: `Bridge ${sellToken.symbol.toUpperCase()} → ${resolvedBuyChainName}`,
    favicon: sellToken.logoUrl || null,
    swapMeta,
    ...(rescueRecipient && { rescueOutput: freshQuote.data?.rescueOutput }),
    bridge: {
      sourceChainId: sellChainId,
      destinationChainId: buyChainId,
      destinationChainName: resolvedBuyChainName,
      routeName: route.routeDetails?.name,
      receiverAddress: rescueRecipient ?? fromAddress,
      requestHash: route.quoteId,
    },
  });

  const { batchTx, delegation } = deferBatch ? { batchTx: null, delegation: null } : await buildSwapBatchPlan({
    transactions,
    accountType,
    accountId,
    chainId: sellChainId,
    fromAddress,
  });

  const quote = {
    buyAmount: route.output.amount,
    sellAmount: sellAmountWei,
    buyToken: transactionData.to,
    sellToken: sellToken.contractAddress,
    gas: "0",
    gasPrice: "0",
    totalNetworkFee: "0",
    liquidityAvailable: true,
    minBuyAmount: route.output.minAmountOut ?? (deferBatch ? "0" : route.output.amount),
    allowanceTarget: approval?.spenderAddress ?? "",
    issues: {},
    fees: {},
    feeBps: freshQuote.data?.feeBps,
    feeTierFallback: freshQuote.data?.feeTierFallback,
    route: { fills: [] },
  } as SwapQuoteResponse;

  const expiry = route.quoteExpiry ?? route.expiresAt ?? freshQuote.data?.result?.quoteExpiry;
  const expiresAt = rescueRecipient ? freshQuote.data?.reviewExpiresAt : expiry && expiry < 1e12 ? expiry * 1000 : expiry;
  if (rescueRecipient) {
    if (!expiresAt || !freshQuote.data?.rescueOutput) throw Error("Refresh the receiver quote.");
    for (const entry of transactions) entry.reviewExpiresAt = expiresAt;
  }
  if (expiresAt !== undefined && (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now())) {
    throw Error("Bridge quote expired. Refresh the route.");
  }
  return { transactions, batchTx, delegation, quote, expiresAt };
}
