import { isAddress, maxUint256, zeroAddress } from "viem";
import { BUNGEE_API_URL, bungeeHeaders } from "../bridge/bungee";

interface SwapRequest {
  chainId: string;
  sellToken: string;
  buyToken: string;
  sellAmount: string;
  taker: string | null;
  recipient?: string;
  slippageBps: number;
  feeRecipient: string;
  feeBps: string;
  executable: boolean;
}

const native = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
// Socket requires a sender even for a disconnected price preview.
// Never return transaction data for previews.
const previewAddress = "0x1111111111111111111111111111111111111111";

function same(value: unknown, expected: string) {
  return typeof value === "string" && value.toLowerCase() === expected.toLowerCase();
}

function uint(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,78}$/.test(value) && BigInt(value) <= maxUint256;
}

function address(value: unknown): value is string {
  return typeof value === "string" && isAddress(value) && value !== zeroAddress;
}

// Adapt Socket V3 direct EVM routes to the existing swap clients. A bridge,
// signature order or extra native debit cannot be executed as a plain swap.
export async function fetchSocketSwap(request: SwapRequest) {
  const { chainId, sellToken, buyToken, sellAmount, slippageBps, feeBps, feeRecipient } = request;
  if (request.executable && !request.taker) return null;
  const userAddress = request.taker ?? previewAddress;
  const receiverAddress = request.recipient ?? userAddress;
  const params = new URLSearchParams({
    userOps: "tx", userAddress, receiverAddress,
    originChainId: chainId, destinationChainId: chainId,
    inputToken: sellToken, outputToken: buyToken, inputAmount: sellAmount,
    slippage: String(slippageBps / 100),
  });
  const charge = !!feeRecipient && feeBps !== "0";
  if (charge) {
    params.set("feeBps", feeBps);
    params.set("feeTakerAddress", feeRecipient);
  }

  const response = await fetch(`${BUNGEE_API_URL}/v3/swap/quote?${params}`, {
    headers: bungeeHeaders(), cache: "no-store", signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return null;
  const { success, result } = await response.json();
  if (success !== true || !Array.isArray(result?.routes) ||
      String(result.originChainId) !== chainId || String(result.destinationChainId) !== chainId ||
      !same(result.userAddress, userAddress) || !same(result.receiverAddress, receiverAddress) ||
      !same(result.input?.token?.address, sellToken) || result.input?.amount !== sellAmount) return null;

  // Rescue and Gas Tank in v4.5.0 replace the deadline with 90s from
  // receipt. Allow for the client's 15s request timeout or fall back to 0x.
  const minReviewMs = request.recipient ? 90_000 + 15_000 : 0;
  const nativeSell = same(sellToken, native);
  for (const route of result.routes) {
    const tx = route?.txData?.object;
    const details = route?.routeDetails;
    const output = route?.output;
    const gas = route?.gasFee;
    // Some DEXes (e.g. OpenOcean) return a numeric gas limit.
    const gasLimit = Number.isSafeInteger(gas?.gasLimit) ? String(gas.gasLimit) : gas?.gasLimit;
    // v4.5.0 expects a millisecond deadline. Leave time for the request to
    // reach the wallet and for the signed transaction to reach the network.
    const reviewExpiresAt = route?.expiresAt * 1000 - 10_000;
    if (route?.userOp !== "tx" || route.txData?.kind !== "evm_tx" ||
        !details?.dexDetails || details.bridgeDetails || String(tx?.chainId) !== chainId ||
        !address(tx.to) || typeof tx.data !== "string" || !/^0x(?:[\da-f]{2}){4,}$/i.test(tx.data) ||
        !uint(tx.value) || BigInt(tx.value) !== (nativeSell ? BigInt(sellAmount) : 0n) ||
        !Number.isSafeInteger(reviewExpiresAt) || reviewExpiresAt <= Date.now() + minReviewMs) continue;

    if (!same(output?.token?.address, buyToken) || String(output.token.chainId) !== chainId ||
        !uint(output.amount) || !uint(output.minAmountOut)) continue;

    if (!uint(gasLimit) || BigInt(gasLimit) === 0n ||
        !uint(gas.gasPrice) || !uint(gas.estimatedFee)) continue;

    const approval = route.approval;
    if (nativeSell ? approval != null :
        !address(approval?.spenderAddress) || !same(approval.spenderAddress, tx.to) ||
        !same(approval.tokenAddress, sellToken) ||
        !same(approval.userAddress, userAddress) || approval.amount !== sellAmount) continue;

    const fee = details.feeDetails;
    if (charge ? !same(fee?.feeTakerAddress, feeRecipient) || String(fee.feeBps) !== feeBps ||
        !uint(fee.feeAmount) || (!same(fee.feeToken?.address, sellToken) && !same(fee.feeToken?.address, buyToken))
        : fee && fee.feeAmount !== "0") continue;

    // Socket applies slippage before subtracting a fixed output fee. Bound
    // that fee by the requested rate before using it to validate the minimum.
    const net = BigInt(output.amount);
    const minimum = BigInt(output.minAmountOut);
    const outputFee = charge && same(fee.feeToken.address, buyToken) ? BigInt(fee.feeAmount) : 0n;
    const gross = net + outputFee;
    if (gross > maxUint256 || outputFee > gross * BigInt(feeBps) / 10000n) continue;
    // Recipient-directed clients (Gas Tank) independently require a net floor.
    const adjustment = request.recipient ? 0n : outputFee;
    const floor = (net + adjustment) * BigInt(10000 - slippageBps) / 10000n - adjustment;
    if (minimum === 0n || minimum > net || minimum < floor) continue;

    const spender = approval?.spenderAddress;
    const source = details.dexDetails.protocol?.displayName;
    return {
      routeSource: "socket",
      reviewExpiresAt,
      liquidityAvailable: true, sellToken, buyToken, sellAmount,
      buyAmount: output.amount, minBuyAmount: output.minAmountOut,
      gas: gasLimit, gasPrice: gas.gasPrice, totalNetworkFee: gas.estimatedFee,
      allowanceTarget: spender ?? "",
      issues: spender ? { allowance: { spender, expected: sellAmount } } : {},
      fees: charge ? { integratorFee: {
        token: fee.feeToken.address, amount: fee.feeAmount, type: "volume",
      } } : {},
      route: { fills: [{
        from: sellToken, to: buyToken, proportionBps: "10000",
        source: typeof source === "string" && source ? source : "Socket",
      }] },
      ...(request.executable && { transaction: {
        to: tx.to, data: tx.data, value: tx.value, gas: gasLimit, gasPrice: gas.gasPrice,
      } }),
    };
  }
  return null;
}
