import type { GasEstimate } from "./types";

export function failedEstimate(error: string, nativeCurrencySymbol = "ETH", gasLimit = "0"): GasEstimate {
  return {
    gasLimit,
    maxFeePerGas: "0",
    maxPriorityFeePerGas: "0",
    baseFee: "0",
    estimatedCostWei: "0",
    nativePriceUsd: null,
    nativeCurrencySymbol,
    accountBalance: "0",
    insufficientBalance: false,
    estimationFailed: true,
    estimationError: error,
    dappProvidedGas: false,
  };
}
