import { formatUnits, isAddress, parseUnits, zeroAddress } from "viem";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { SwapQuoteResponse, TokenInfo } from "@/chrome/swapApi";
import type { PreparedSwapPlan } from "../Swap/swapViewTypes";

export const MAX_INPUTS = 10;
export type InputAsset = { token: PortfolioToken; amount: string };
export type Output = {
  chainId: number;
  address: string;
  info: TokenInfo;
  logo?: string;
  price: number;
  slippageBps: number;
};
export type Price = { buyAmount: string; indicative?: SwapQuoteResponse };
export type Leg = InputAsset & { quote?: SwapQuoteResponse };
export type Group = Omit<PreparedSwapPlan, "quote"> & {
  chainId: number;
  chainName: string;
  legs: Leg[];
};

export function assetKey(token: PortfolioToken) {
  return token.chainId + ":" + token.contractAddress.toLowerCase();
}

export function sharesSymbol(token: PortfolioToken, other: PortfolioToken) {
  return other.chainId === token.chainId && other.symbol.toLowerCase() === token.symbol.toLowerCase()
    && assetKey(other) !== assetKey(token);
}

export function units(amount: string, decimals: number) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255 ||
      !/^(?:\d+\.?\d*|\.\d+)$/.test(amount) ||
      (amount.split(".")[1]?.length ?? 0) > decimals) return 0n;
  const value = parseUnits(amount, decimals);
  return value < 2n ** 256n ? value : 0n;
}

export function isFunded(token: PortfolioToken) {
  return (token.contractAddress === "native" ? token.decimals === 18 :
    isAddress(token.contractAddress, { strict: false }) && token.contractAddress !== zeroAddress)
    && units(token.balance, token.decimals) > 0n;
}

export function portion(token: PortfolioToken, percent: number) {
  return formatUnits(units(token.balance, token.decimals) * BigInt(percent) / 100n, token.decimals);
}

export function amountIssue({ token, amount }: InputAsset) {
  const value = units(amount, token.decimals);
  if (!value) return "Enter a valid amount";
  const balance = units(token.balance, token.decimals);
  if (value > balance) return "Insufficient balance";
  if (token.contractAddress === "native" && value === balance) return "Leave some for gas";
  return null;
}

export function groupByNetwork<T extends InputAsset>(items: T[]) {
  const groups = new Map<number, T[]>();
  for (const item of items) {
    const id = item.token.chainId;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(item);
  }
  return groups;
}

export function impact(item: InputAsset, buyAmount: string, output: Output) {
  const cost = Number(item.amount) * item.token.priceUsd;
  const received = Number(formatUnits(BigInt(buyAmount), output.info.decimals)) * output.price;
  return cost > 0 && received > 0 ? (1 - received / cost) * 100 : null;
}

export function totalOutput(prices: Price[]) {
  return prices.reduce((sum, price) => sum + BigInt(price.buyAmount), 0n).toString();
}
