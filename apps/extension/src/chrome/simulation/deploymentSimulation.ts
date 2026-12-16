import {
  decodeAbiParameters,
  decodeFunctionResult,
  encodeFunctionData,
  formatUnits,
  getAddress,
  getContractAddress,
  isHex,
  parseEther,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { extractCalldataAddressCandidates } from "../calldataAddressCandidates";
import {
  formatAmount,
  normalizeRawNftsReceived,
} from "./assetChangeNormalization";
import {
  MAX_SIMULATION_ASSET_CHANGES,
  SIMULATION_GAS_LIMIT,
} from "./constants";
import { previewFirstCreation } from "./creationPreview";
import { buildSimulationResult } from "./resultBuilder";
import { DEPLOYMENT_SIMULATOR_ABI } from "./simulatorContract";
import { buildIsolatedSimulatorOverride } from "./simulatorOverride";
import { callSimulatorWithLogs } from "./simulatorCall";

function metadataString(data: Hex, fallback: string) {
  try {
    const [value] = decodeAbiParameters([{ type: "string" }], data);
    return value.trim().slice(0, 96) || fallback;
  } catch {
    return fallback;
  }
}

async function deploymentCandidates(
  client: PublicClient,
  from: Address,
  predicted: Address,
  data: Hex,
  value: bigint,
  nonce: number,
) {
  const addresses = new Set<Address>([predicted]);
  try {
    const { accessList, error } = await client.request({
      method: "eth_createAccessList",
      params: [
        {
          from,
          data,
          value: toHex(value),
          nonce: toHex(nonce),
          gas: toHex(SIMULATION_GAS_LIMIT),
        },
        "latest",
      ],
    });
    for (const entry of accessList) {
      const address = getAddress(entry.address);
      if (address !== from) addresses.add(address);
      if (addresses.size >= MAX_SIMULATION_ASSET_CHANGES) break;
    }
    // An execution error can accompany a partial list in a successful RPC response.
    if (!error) return [...addresses];
  } catch {
    // Some clients require a destination even for creation access lists.
  }
  for (const address of extractCalldataAddressCandidates(data, [
    from,
    predicted,
  ])) {
    if (addresses.size >= MAX_SIMULATION_ASSET_CHANGES) break;
    addresses.add(address);
  }
  // A preflight against current state would discard the yet-to-exist token.
  return [...addresses];
}

export async function simulateDeployment(
  client: PublicClient,
  tx: { data?: string; value?: string; nonce?: number; chainId: number },
  from: Address,
) {
  const data = tx.data;
  if (!isHex(data) || data === "0x" || data.length % 2)
    throw new Error("Invalid init code");
  const value = BigInt(tx.value || "0");
  const nonce =
    tx.nonce ??
    (await client.getTransactionCount({ address: from, blockTag: "pending" }));
  if (!Number.isSafeInteger(nonce) || nonce < 0)
    throw new Error("Invalid deployment nonce");
  const predicted = getContractAddress({ from, nonce: BigInt(nonce) });
  const candidates = await deploymentCandidates(
    client,
    from,
    predicted,
    data,
    value,
    nonce,
  );
  const {
    success,
    ethDelta,
    tokens,
    deltas,
    receipts,
    deployment,
    erc1155Deltas,
  } =
    nonce === 0
      ? await previewFirstCreation(client, from, data, value, candidates)
      : await previewCreate(
          client,
          from,
          data,
          value,
          candidates,
          nonce,
          predicted,
        );
  const index = tokens.indexOf(predicted);
  const nftsReceived = normalizeRawNftsReceived(receipts);
  const preview = await buildSimulationResult(client, tx.chainId, from, {
    txSuccess: success,
    ethDelta,
    nftsReceived,
    tokens: tokens.filter((_, i) => i !== index),
    deltas: deltas.filter((_, i) => i !== index),
    erc1155Deltas,
  });
  // Never cache hypothetical metadata by address. Another deployment using
  // this same nonce could have a completely different symbol and precision.
  if (
    success &&
    index >= 0 &&
    !nftsReceived.some((n) => n.token === predicted)
  ) {
    const delta = deltas[index];
    const precision =
      deployment.decimals.length === 66 ? BigInt(deployment.decimals) : 256n;
    const decimals = precision <= 255n ? Number(precision) : 0;
    const amount = formatUnits(delta < 0n ? -delta : delta, decimals);
    preview.tokenChanges.unshift({
      address: predicted,
      simulatedDeployment: true,
      symbol: metadataString(deployment.symbol, predicted.slice(0, 8)),
      name: metadataString(deployment.name, ""),
      decimals,
      rawDelta: delta.toString(),
      formattedAmount:
        precision <= 255n
          ? formatAmount(Number(amount))
          : amount + " raw units",
      direction: delta > 0n ? "in" : "out",
      valueUsd: null,
    });
  }
  // The collection does not exist on-chain yet. Use the same transient
  // metadata as the fungible preview and retain the per-ID URI enrichment.
  for (const change of preview.tokenChanges) {
    if (
      change.nft &&
      change.address.toLowerCase() === predicted.toLowerCase()
    ) {
      change.symbol = metadataString(deployment.symbol, change.symbol);
      change.name = metadataString(deployment.name, change.name);
    }
  }
  return preview;
}

// The outer self-call consumes one nonce before CREATE.
async function previewCreate(
  client: PublicClient,
  from: Address,
  data: Hex,
  value: bigint,
  candidates: Address[],
  nonce: number,
  predicted: Address,
) {
  const result = await callSimulatorWithLogs(client, {
    account: from,
    to: from,
    gas: SIMULATION_GAS_LIMIT,
    data: encodeFunctionData({
      abi: DEPLOYMENT_SIMULATOR_ABI,
      functionName: "simulateDeployment",
      args: [value, data, candidates],
    }),
    stateOverride: [
      {
        ...buildIsolatedSimulatorOverride(from, parseEther("100000")),
        nonce: nonce - 1,
      },
    ],
  });
  if (!result.data) throw new Error("Missing deployment result");
  const [success, ethDelta, tokens, deltas, receipts, deployment] =
    decodeFunctionResult({
      abi: DEPLOYMENT_SIMULATOR_ABI,
      functionName: "simulateDeployment",
      data: result.data,
    });
  if (
    deployment.created !== (success ? predicted : zeroAddress) ||
    tokens.length !== deltas.length ||
    tokens.length > candidates.length
  ) {
    throw new Error("Unexpected deployment result");
  }
  return {
    success,
    ethDelta,
    tokens,
    deltas,
    receipts,
    deployment,
    erc1155Deltas: result.erc1155Deltas,
  };
}
