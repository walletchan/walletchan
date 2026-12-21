import { formatUnits, isAddress, parseUnits, zeroAddress } from "viem";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { SwapQuoteResponse, TokenInfo } from "@/chrome/swapApi";
import { balanceSliderLabel } from "../shared/balanceSlider";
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
export type Leg = InputAsset & { quote?: SwapQuoteResponse; transactions: PreparedSwapPlan["transactions"] };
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

export function maxPortion(token: PortfolioToken) {
  return token.contractAddress === "native" ? 95 : 100;
}

export function portion(token: PortfolioToken, percent: number) {
  return formatUnits(units(token.balance, token.decimals) * BigInt(percent) / 100n, token.decimals);
}

export function createInputAsset(token: PortfolioToken, amount = portion(token, maxPortion(token))): InputAsset {
  return { token, amount };
}

/** Use one base unit per step for small, indivisible balances. Never convert a large balance to Number. */
export function balanceSlider({ token, amount }: InputAsset) {
  const balance = units(token.balance, token.decimals);
  const entered = units(amount, token.decimals);
  const value = entered > balance ? balance : entered;
  const discrete = balance < 100n;
  const rounded = balance ? (value * 100n + balance / 2n) / balance : 0n;
  // portion floors to base units. Recover the original step if rounding down lost it.
  const step = !discrete && balance * (rounded + 1n) / 100n === value ? rounded + 1n : rounded;
  const nearZero = step === 0n && value > 0n;
  const nearFull = step === 100n && value < balance;
  // Keep Home and End reachable for manually entered amounts near either endpoint.
  const percent = nearZero ? 0.1 : nearFull ? 99.9 : Number(step);
  const position = discrete ? Number(value) : percent;
  const limit = discrete ? Number(balance * BigInt(maxPortion(token)) / 100n) : maxPortion(token);
  return {
    position,
    label: balanceSliderLabel(percent),
    percent,
    discretePercent: discrete && balance > 0n ? (step: number) => Math.round(step * 100 / Number(balance)) : undefined,
    // A manually entered native amount can exceed the slider's gas reserve.
    max: Math.max(limit, position),
    amountAt: (step: number) => discrete
      ? formatUnits(BigInt(step), token.decimals)
      : portion(token, step),
  };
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

/** Only aggregate like units. Never present a partial sum as the total. */
export function totalGasUsd(costs: (number | null | undefined)[]) {
  let total = 0;
  for (const cost of costs) {
    if (cost == null || !Number.isFinite(cost) || cost < 0) return null;
    total += cost;
  }
  return costs.length && Number.isFinite(total) ? total : null;
}
