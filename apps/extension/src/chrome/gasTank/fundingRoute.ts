import { encodeFunctionData, erc20Abi, formatUnits, getAddress, isAddress, maxUint256, toHex } from "viem";
import { BUNGEE_NATIVE_TOKEN } from "@walletchan/shared/bungee";
import { isCanonicalUsdc } from "@/constants/canonicalTokens";
import { USDC_LOGO_URL } from "@/constants/externalUrls";
import { fetchBridgeQuote } from "../bridge/client";
import { fetchSwapQuote } from "../swap/quotes";
import { runEthSimulateV1Calls } from "../simulation/ethSimulateClient";
import { BASE, USDC, withdrawalCall } from "./policy";
import { netTokenCredit, tankCredit } from "./fundingProof";
import type { Tank } from "./snapshot";
import type { SwapTxEntry } from "../transactions/swaps/types";

export type FundingInput = {
  logoUrl?: string; decimals?: number; chainId: number; token: string; amount: string; symbol: string; slippageBps: number;
};
export const invalidRoute = () => new Error("Could not verify the Gas Tank recipient or output.");
const positive = (v: string) => typeof v === "string" && /^[1-9]\d{0,77}$/.test(v) && BigInt(v) <= maxUint256;

const transport = { fetchSwapQuote, fetchBridgeQuote, runEthSimulateV1Calls };
export async function fundingRoute(input: FundingInput, from: string, tank: Tank, deps = transport) {
  const { chainId, token, amount, slippageBps } = input;
  const recipient = tank.address;
  const native = token === "native";
  const sell = native ? BUNGEE_NATIVE_TOKEN : getAddress(token);
  const symbol = input.symbol.slice(0, 32);
  const logo = isCanonicalUsdc(chainId, sell) ? USDC_LOGO_URL
    : typeof input.logoUrl === "string" && input.logoUrl.length <= 2048 && input.logoUrl.startsWith("https://")
      ? input.logoUrl : null;
  if (!positive(amount) || !Number.isInteger(slippageBps) || slippageBps < 1 || slippageBps > 10000 ||
      from.toLowerCase() === recipient.toLowerCase() || BigInt(sell) === 0n) throw invalidRoute();
  const direct = chainId === BASE && sell.toLowerCase() === USDC.toLowerCase();
  const kind = direct ? "direct" : chainId === BASE ? "swap" : "bridge";
  const decimals = input.decimals;
  if (decimals !== undefined && (!Number.isInteger(decimals) || decimals < 0 || decimals > 255 ||
      (direct && decimals !== 6))) throw invalidRoute();
  const source = direct || decimals === undefined ? undefined : formatUnits(BigInt(amount), decimals) + " " + symbol;
  const entries: SwapTxEntry[] = [];
  let expiresAt = Date.now() + (direct ? 300_000 : 90_000);
  let output = amount, minimum = amount, estimatedTime: number | undefined;
  let approval: { spender: string; amount: string } | undefined;
  let bridge: SwapTxEntry["bridge"];
  let call: { to: string; data: string; value: string; gas?: string };
  let firmQuote;
  if (direct) {
    call = { ...withdrawalCall(recipient, BigInt(amount)), value: "0x0" };
  } else if (kind === "swap") {
    const q = await deps.fetchSwapQuote({ chainId, taker: from, recipient, sellToken: sell,
      buyToken: USDC, sellAmount: amount, slippageBps });
    if (q.reviewExpiresAt !== undefined) {
      if (!Number.isSafeInteger(q.reviewExpiresAt) || q.reviewExpiresAt <= Date.now()) throw invalidRoute();
      expiresAt = Math.min(expiresAt, q.reviewExpiresAt);
    }
    if (!q.transaction || !q.liquidityAvailable || q.sellToken.toLowerCase() !== sell.toLowerCase() ||
        q.buyToken.toLowerCase() !== USDC.toLowerCase() || q.sellAmount !== amount ||
        q.issues?.permit2Approval || q.issues?.balance) throw invalidRoute();
    if (q.issues?.allowance) approval = { spender: q.issues.allowance.spender, amount };
    call = q.transaction;
    output = q.buyAmount;
    minimum = q.minBuyAmount;
    firmQuote = q;
  } else {
    const q = await deps.fetchBridgeQuote({ userAddress: from, receiverAddress: recipient, originChainId: chainId,
      destinationChainId: BASE, inputToken: sell, outputToken: USDC, inputAmount: amount, slippage: slippageBps / 100 });
    const route = q.result?.manualRoutes?.[0];
    const source = q.result?.input;
    if (!q.success || !route?.txData || !route.quoteId || route.txData.chainId !== chainId ||
        source?.amount !== amount || source.token.address.toLowerCase() !== sell.toLowerCase() ||
        (source.token.chainId && source.token.chainId !== chainId) ||
        route.output.token.address.toLowerCase() !== USDC.toLowerCase() ||
        (route.output.token.chainId && route.output.token.chainId !== BASE)) throw invalidRoute();
    const limit = route.expiresAt ?? route.quoteExpiry ?? q.result?.quoteExpiry;
    if (limit !== undefined) expiresAt = Math.min(expiresAt, limit < 1e12 ? limit * 1000 : limit);
    const a = route.approvalData;
    if (a) {
      if (a.tokenAddress.toLowerCase() !== sell.toLowerCase() ||
          (a.userAddress && a.userAddress.toLowerCase() !== from.toLowerCase())) throw invalidRoute();
      approval = { spender: a.spenderAddress, amount: a.amount };
    }
    call = route.txData;
    output = route.output.amount;
    minimum = route.output.minAmountOut ?? String(BigInt(output) * BigInt(10000 - slippageBps) / 10000n);
    estimatedTime = route.estimatedTime;
    firmQuote = { buyAmount: output, minBuyAmount: minimum, sellAmount: amount, buyToken: USDC,
      sellToken: sell, gas: "0", gasPrice: "0", totalNetworkFee: "0", liquidityAvailable: true,
      allowanceTarget: a?.spenderAddress ?? "", issues: {}, fees: {}, route: { fills: [] },
      feeBps: q.feeBps, feeTierFallback: q.feeTierFallback };
    bridge = { sourceChainId: chainId, destinationChainId: BASE, destinationChainName: "Base",
      receiverAddress: recipient, routeName: route.routeDetails?.name, requestHash: route.quoteId };
  }
  if (!positive(output) || !positive(minimum) || BigInt(output) < BigInt(minimum) ||
      BigInt(minimum) < BigInt(output) * BigInt(10000 - slippageBps) / 10000n ||
      !isAddress(call.to) || !/^0x([0-9a-f]{2}){4,65536}$/i.test(call.data) ||
      !Number.isSafeInteger(expiresAt) || BigInt(call.value) > maxUint256 ||
      (bridge ? BigInt(call.value) < (native ? BigInt(amount) : 0n) : BigInt(call.value) !== (native ? BigInt(amount) : 0n))) throw invalidRoute();
  if (approval) {
    if (native || !positive(approval.amount) || BigInt(approval.amount) > BigInt(amount) ||
        !isAddress(approval.spender)) throw invalidRoute();
    entries.push({ tx: { chainId, from, to: sell, value: "0x0", data: encodeFunctionData({
      abi: erc20Abi, functionName: "approve", args: [getAddress(approval.spender), BigInt(approval.amount)],
    }) }, functionName: "approve", origin: "Approve " + symbol, favicon: logo, reviewExpiresAt: expiresAt });
  }
  entries.push({ tx: { from, chainId, to: call.to, data: call.data, value: toHex(BigInt(call.value)),
    ...(call.gas && {gas: call.gas}) }, origin: "Gas Tank top up", favicon: null, bridge,
    functionName: direct ? "transfer" : kind, reviewExpiresAt: expiresAt,
    swapMeta: { sellTokenSymbol: direct ? "USDC" : symbol, sellTokenLogo: logo, buyTokenSymbol: "USDC",
      buyTokenLogo: USDC_LOGO_URL, tankFunding: { recipient, kind, output, minimum, ...(source && { source }),
        ...(bridge && decimals !== undefined && { input: {token: native ? "native" : sell, amount, decimals} }) } },
  });
  if (kind === "swap") {
    const sim = await deps.runEthSimulateV1Calls(entries.map(({tx}) => ({
      to: tx.to!, data: tx.data, value: tx.value,
    })), from, chainId).catch(() => null);
    const logs = sim?.callResults.at(-1)?.logs ?? [];
    if (sim && (sim.callResults.some(c => c.status === "0x0") ||
        (logs.length && ((!native && netTokenCredit(logs,sell,from) !== -BigInt(amount)) ||
          tankCredit(logs, recipient) < BigInt(minimum))))) throw invalidRoute();
  }
  if (Date.now() >= expiresAt) throw invalidRoute();
  return { entries, output, minimum, expiresAt, estimatedTime, kind, firmQuote };
}
