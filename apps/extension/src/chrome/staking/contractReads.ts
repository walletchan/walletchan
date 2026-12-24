import { DRIP_ADDRESSES } from "@walletchan/contract-addresses";
import { isAddress, type ContractFunctionParameters } from "viem";
import { MULTICALL3_ADDRESS } from "../simulation/constants";
import { rpcFailureReason } from "../network/rpcDiagnostics";
import { createSwapPublicClient } from "../swap/rpcClient";
import { stakingErc20Abi, wchanVaultAbi } from "./abi";

const BASE_CHAIN_ID = 8453;
const addresses = DRIP_ADDRESSES[BASE_CHAIN_ID];

export interface WchanStakingState {
  wchanBalance: string;
  stakedBalance: string;
  allowance: string;
  penaltyBps: string;
  lastDepositTimestamp: string;
  earnedWeth: string;
  previewAmount: string | null;
}

export async function getWchanStakingState(input: {
  owner: unknown;
  balanceOnly?: boolean;
  previewOnly?: boolean;
  previewMode?: unknown;
  previewAmount?: unknown;
}): Promise<WchanStakingState | Pick<WchanStakingState, "stakedBalance"> | Pick<WchanStakingState, "previewAmount">> {
  if (typeof input.owner !== "string" || !isAddress(input.owner)) {
    throw new Error("A valid staking account address is required");
  }
  const owner = input.owner as `0x${string}`;
  const previewMode = input.previewMode === "unstake" ? "unstake" : "stake";
  const previewAmount = parsePreviewAmount(input.previewAmount);
  const client = await createSwapPublicClient(BASE_CHAIN_ID);
  if (!client) throw new Error("Base RPC is not configured");

  const vault = { address: addresses.wchanVault, abi: wchanVaultAbi } as const;
  const token = { address: addresses.wchan, abi: stakingErc20Abi } as const;
  const shares = { ...vault, functionName: "balanceOf", args: [owner] } as const;
  if (input.balanceOnly) return { stakedBalance: (await client.readContract(shares)).toString() };

  const preview: ContractFunctionParameters | null = previewAmount === null ? null : previewMode === "stake"
    ? { ...vault, functionName: "previewDeposit", args: [previewAmount] } as const
    : { ...vault, functionName: "previewRedeemNet", args: [previewAmount, owner] } as const;
  if (input.previewOnly) {
    return { previewAmount: preview ? asDecimal(await client.readContract(preview)) : null };
  }

  // All reads take an explicit owner or amount, so Multicall3 can be the caller.
  const contracts: ContractFunctionParameters[] = [
    { ...token, functionName: "balanceOf", args: [owner] },
    shares,
    { ...token, functionName: "allowance", args: [owner, addresses.wchanVault] },
    { ...vault, functionName: "getPenaltyBps", args: [owner] },
    { ...vault, functionName: "lastDepositTimestamp", args: [owner] },
    { ...vault, functionName: "earned", args: [owner] },
    ...(preview ? [preview] : []),
  ];
  const values = await client.multicall({
    contracts, multicallAddress: MULTICALL3_ADDRESS, allowFailure: false,
  }).catch(error => {
    // Support forks without Multicall3, but never multiply a provider outage.
    if (rpcFailureReason(error)) throw error;
    return Promise.all(contracts.map(contract => client.readContract(contract)));
  });
  const [wchanBalance, stakedBalance, allowance, penaltyBps, lastDepositTimestamp, earnedWeth, output] =
    values.map(asDecimal);
  return { wchanBalance, stakedBalance, allowance, penaltyBps, lastDepositTimestamp, earnedWeth,
    previewAmount: output ?? null };
}

function asDecimal(value: unknown): string {
  if (typeof value !== "bigint") throw new Error("Invalid staking result");
  return value.toString();
}

function parsePreviewAmount(value: unknown): bigint | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{1,80}$/u.test(value)) {
    throw new Error("Invalid staking preview amount");
  }
  const parsed = BigInt(value);
  return parsed > 0n ? parsed : null;
}

export async function readBundleShares(owners: `0x${string}`[]) {
  const client = await createSwapPublicClient(BASE_CHAIN_ID);
  if (!client) throw new Error("Base RPC is not configured");
  const results = await client.multicall({
    multicallAddress: MULTICALL3_ADDRESS,
    contracts: owners.map(owner => ({
      address: addresses.wchanVault, abi: wchanVaultAbi, functionName: "balanceOf", args: [owner],
    } as const)),
  });
  return results.map(result => result.status === "success" ? result.result : null);
}
