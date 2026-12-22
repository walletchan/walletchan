import {
  createPublicClient,
  decodeFunctionResult,
  encodeFunctionData,
  type Address,
  type PublicClient,
  type Hex,
} from "viem";
import { secureHttpTransport } from "../network/rpcClient";
import { buildIsolatedSimulatorOverride } from "../simulation/simulatorOverride";
import type { BatchGasCall, RawBatchGasResult } from "./types";

const RPC_TIMEOUT = 15_000;
const SIMULATE_BATCH_GAS_ABI = [
  {
    type: "function" as const,
    name: "simulateBatchGas" as const,
    inputs: [
      {
        name: "calls",
        type: "tuple[]" as const,
        components: [
          { name: "to", type: "address" as const },
          { name: "value", type: "uint256" as const },
          { name: "data", type: "bytes" as const },
        ],
      },
    ],
    outputs: [
      { name: "allSuccess", type: "bool" as const },
      { name: "gasUsedPerCall", type: "uint256[]" as const },
    ],
    stateMutability: "nonpayable" as const,
  },
] as const;

// Shared unsigned measurement. Rescue supplies its pinned, no-retry read
// client and block, and only invokes this on an explicitly public route.
export async function measureBatchCalls(
  client: PublicClient,
  source: Address,
  calls: { to: Address; data: Hex; value: bigint }[],
  blockNumber?: bigint,
) {
  const data = encodeFunctionData({
    abi: SIMULATE_BATCH_GAS_ABI, functionName: "simulateBatchGas", args: [calls],
  });
  const result = await client.call({
    account: source, to: source, data, blockNumber,
    stateOverride: [buildIsolatedSimulatorOverride(source)],
  });
  if (!result.data) return null;
  const [allSuccess, gasUsedPerCall] = decodeFunctionResult({
    abi: SIMULATE_BATCH_GAS_ABI, functionName: "simulateBatchGas", data: result.data,
  });
  return gasUsedPerCall.length === calls.length ? { allSuccess, gasUsedPerCall } : null;
}

export async function tryBatchGasInjection(
  calls: BatchGasCall[],
  fromAddress: string,
  chainId: number,
  rpcUrl: string,
): Promise<RawBatchGasResult[] | null> {
  try {
    const client = createPublicClient({
      transport: secureHttpTransport(rpcUrl, {
        timeout: RPC_TIMEOUT,
        retryCount: 1,
      }, { chainId, priority: "review" }),
    });
    const encodedCalls = calls.map((call) => ({
      to: call.to as Address,
      value:
        call.value && call.value !== "0x0" ? BigInt(call.value) : 0n,
      data: (call.data && call.data !== "0x" ? call.data : "0x") as `0x${string}`,
    }));
    const result = await measureBatchCalls(client, fromAddress as Address, encodedCalls);
    if (!result) return null;
    const { allSuccess, gasUsedPerCall } = result;
    console.log(
      `[batchGas] tier-2 injection ok (allSuccess=${allSuccess}): [${gasUsedPerCall.map(String).join(", ")}]`,
    );
    return gasUsedPerCall.map((gas) => ({
      gasLimit: gas * 2n,
      fallbackUsed: false,
    }));
  } catch (error: any) {
    console.log(
      `[batchGas] tier-2 injection failed on chain ${chainId}:`,
      error?.message || error,
    );
    return null;
  }
}
