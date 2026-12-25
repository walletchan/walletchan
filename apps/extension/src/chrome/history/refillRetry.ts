import { formatUnits, isAddress } from "viem";
import type { CompletedTransaction } from "./types";

export type RetryForm = NonNullable<ReturnType<typeof retryInputs>>;

export interface RefillRetry {
  sell: string;
  sellDecimals: number;
  amount: string;
  buy: string;
  buyDecimals: number;
  slippageBps: number;
}

// Only form inputs cross this boundary. No route, approval, quote or calldata.
export function retryInputs(tx: CompletedTransaction, accountId?: string, address?: string) {
  const meta = tx.swapMeta;
  const input = meta?.refillRetry;
  if (!input || !meta || !address || !accountId || tx.accountId !== accountId || (tx.accountType !== "seedPhrase" && tx.accountType !== "privateKey") ||
      tx.tx.from.toLowerCase() !== address?.toLowerCase() || tx.txHash || tx.broadcastUncertain ||
      tx.gasTank?.stage !== "paused" || !tx.gasTank.destinationTxHash || tx.status !== "failed" ||
      meta.tankFunding || meta.sellTokenSymbols || tx.bridge?.routes ||
      (tx.bridge?.receiverAddress && tx.bridge.receiverAddress.toLowerCase() !== address.toLowerCase()) ||
      typeof input.sell !== "string" || (input.sell !== "native" && !isAddress(input.sell)) ||
      typeof input.buy !== "string" || !isAddress(input.buy) ||
      ![input.sellDecimals,input.buyDecimals].every(n => Number.isInteger(n) && n >= 0 && n <= 255) ||
      typeof input.amount !== "string" || !/^[1-9]\d{0,77}$/.test(input.amount) ||
      !Number.isInteger(input.slippageBps) || input.slippageBps < 1 || input.slippageBps > 10000) return;
  return {
    accountId, address, id: tx.id, amount: formatUnits(BigInt(input.amount), input.sellDecimals),
    buyChainId: tx.bridge?.destinationChainId ?? tx.chainId, slippageBps: input.slippageBps,
    sell: {contractAddress:input.sell, chainId:tx.chainId, decimals:input.sellDecimals,
      symbol:meta.sellTokenSymbol, name:meta.sellTokenSymbol, logoUrl:meta.sellTokenLogo ?? undefined,
      balance:"0", balanceFormatted:"0", priceUsd:0, valueUsd:0},
    buy: {address:input.buy, decimals:input.buyDecimals, symbol:meta.buyTokenSymbol,
      name:meta.buyTokenSymbol, logoURI:meta.buyTokenLogo ?? undefined},
  };
}
