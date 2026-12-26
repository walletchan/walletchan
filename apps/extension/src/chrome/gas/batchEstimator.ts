import { createPublicClient, type Address } from "viem";
import { getNativeCurrencySymbol } from "@/constants/chainRegistry";
import { secureHttpTransport } from "../network/rpcClient";
import { getRpcUrl } from "../transactions/rpcConfig";
import { RpcEndpointError } from "../network/rpcDiagnostics";
import { estimateBalance } from "./reviewBalance";
import { estimateFees } from "./feeEstimator";
import { fetchNativePrice } from "./client";
import { tryBatchGasInjection } from "./batchInjection";
import { estimateIndividualWithFallback } from "./batchFallback";
import {
  buildBatchEstimates,
  makeFailedBatchEstimate,
  type BatchEstimateContext,
} from "./batchResult";
import { tryEthSimulateV1 } from "./batchSimulation";
import { GAS_CHAIN_BY_ID, serializeFeeTiers } from "./singlePolicy";
import type { BatchGasCall, GasEstimate } from "./types";

const RPC_TIMEOUT = 15_000;

export async function estimateBatchGasSequential(
  calls: BatchGasCall[],
  fromAddress: string,
  chainId: number,
): Promise<GasEstimate[]> {
  const rpcUrl = await getRpcUrl(chainId);
  if (!rpcUrl) {
    if (calls.length === 0) return [];
    const failed = await makeFailedBatchEstimate(chainId, "No RPC URL configured");
    return calls.map(() => ({ ...failed }));
  }
  try {
    console.log(
      `[batchGas] chainId=${chainId} rpcHost=${new URL(rpcUrl).host} calls=${calls.length}`,
    );
  } catch {
    // RPC-host logging is diagnostic only.
  }
  const client = createPublicClient({
    transport: secureHttpTransport(rpcUrl, {
      timeout: RPC_TIMEOUT,
      retryCount: 1,
    }, { chainId, priority: "review" }),
  });
  const [fees, balance, nativePriceUsd, nativeCurrencySymbol] =
    await Promise.all([
      estimateFees(client, chainId).catch(() => null),
      estimateBalance(client, chainId, fromAddress as Address),
      fetchNativePrice(chainId),
      getNativeCurrencySymbol(chainId),
    ]);
  if (!fees) throw new RpcEndpointError("unavailable");
  const context: BatchEstimateContext = {
    maxFeePerGas: fees.maxFeePerGas,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    baseFee: fees.baseFee,
    balance,
    nativePriceUsd,
    nativeCurrencySymbol,
    tiers: serializeFeeTiers(fees),
    predictedNextBaseFee: fees?.predictedNextBaseFee?.toString(),
  };

  const nonStandardGas =
    GAS_CHAIN_BY_ID.get(chainId)?.usesNonStandardGasModel;
  if (!nonStandardGas) {
    const simulated = await tryEthSimulateV1(
      calls,
      fromAddress,
      chainId,
      rpcUrl,
    );
    if (simulated) return buildBatchEstimates(simulated, context);
    const injected = await tryBatchGasInjection(
      calls,
      fromAddress,
      chainId,
      client,
    );
    if (injected) return buildBatchEstimates(injected, context);
  }

  console.log(
    "[batchGas] Falling back to individual estimation with generous buffer",
  );
  return buildBatchEstimates(
    await estimateIndividualWithFallback(calls, fromAddress, client),
    context,
  );
}
