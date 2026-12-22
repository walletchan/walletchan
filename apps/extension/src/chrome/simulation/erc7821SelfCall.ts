import {
  BaseError,
  ExecutionRevertedError,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { call } from "viem/actions";
import { decodeErc7821Batch } from "../../lib/erc7821Decode";
import { encodeBatchCalls } from "../batch/batchTxEncoding";
import { MAX_BATCH_CALLS, MAX_HEX_DATA_CHARS } from "../provider/limits";
import { simulateBatchAssetChanges } from "./batchSimulation";
import { SIMULATION_GAS_LIMIT } from "./constants";
import type { SimulationResult } from "./types";

/**
 * Installing TxSimulator at the sender would also replace the destination.
 * Only the original self-call can tell us whether the delegate accepts it.
 * Replay inner calls separately for asset deltas after that check succeeds.
 */
export async function simulateErc7821SelfCall(
  client: PublicClient,
  from: Address,
  data: Hex,
  value: bigint,
  chainId: number,
  empty: SimulationResult,
): Promise<SimulationResult> {
  const unavailable = {
    ...empty,
    simulationFailed: true,
    simulationError: "ERC-7821 simulation unavailable",
  };
  try {
    await call({ ...client, ccipRead: false }, {
      account: from,
      to: from,
      data,
      value,
      gas: SIMULATION_GAS_LIMIT,
    });
  } catch (error) {
    if (
      error instanceof BaseError &&
      error.walk((cause) => cause instanceof ExecutionRevertedError)
    ) {
      return { ...empty, txSuccess: false };
    }
    return unavailable;
  }

  try {
    // An EOA with no delegate can accept arbitrary calldata without executing it.
    // Project only the bounded plain mode emitted by our batch encoder.
    if (value !== 0n || data.length > MAX_HEX_DATA_CHARS) return unavailable;
    const code = await client.getCode({ address: from });
    if (!code || !/^0xef0100[0-9a-f]{40}$/i.test(code)) return unavailable;
    const delegate = `0x${code.slice(8)}` as Address;
    if (!(await client.getCode({ address: delegate }))) return unavailable;

    const calls = decodeErc7821Batch(data);
    if (
      !calls?.length ||
      calls.length > MAX_BATCH_CALLS ||
      encodeBatchCalls(calls, from).data !== data
    ) return unavailable;

    const assets = await simulateBatchAssetChanges(calls, from, chainId, {
      candidateDiscovery: { selfCallData: data },
      includeApprovals: false,
    });
    return assets.txSuccess && !assets.simulationFailed ? assets : unavailable;
  } catch {
    return unavailable;
  }
}
