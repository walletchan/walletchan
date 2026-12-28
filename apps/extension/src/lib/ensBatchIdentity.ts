import {
  decodeFunctionResult,
  encodeFunctionData,
  namehash,
  parseAbi,
  zeroAddress,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { normalize, packetToBytes, parseAvatarRecord } from "viem/ens";
import { L2ResolverAbi } from "@/lib/L2ResolverAbi";
import {
  BASENAME_L2_RESOLVER_ADDRESS,
  GWEI_NAME_NFT_AVATAR_ABI,
  convertReverseNodeToBytes,
  getBaseNameServiceClient,
  getMainnetNameServiceClient,
  getMegaName,
  getNameAvatar,
  sanitizeResolvedName,
  ensCoinType,
  isNameForAddress,
  getL2EnsName,
} from "@/lib/ensUtils";
import { isXnsName, resolveXnsAddress, xnsRegistry } from "@/lib/xnsResolution";
import { GWEI_CONTRACT, WEI_CONTRACT, normalizeWeiName } from "@/utils/wei";
import { isMega } from "@/utils/mega";

const MULTICALL3_ADDRESS = "0xca11bde05977b3631167028862be2a173976ca11" as const;
const ENS_UNIVERSAL_RESOLVER_ADDRESS = "0xeeeeeeee14d718c2b47d9923deab1335e144eeee" as const;
const LOCAL_BATCH_GATEWAY_URL = "x-batch-gateway:true";

const WEI_ABI = parseAbi([
  "function reverseResolve(address addr) view returns (string)",
  "function computeId(string fullName) view returns (uint256)",
  "function resolve(uint256 tokenId) view returns (address)",
]);

const ENS_REVERSE_ABI = [{
  name: "reverseWithGateways",
  type: "function",
  stateMutability: "view",
  inputs: [
    { name: "reverseName", type: "bytes" },
    { name: "coinType", type: "uint256" },
    { name: "gateways", type: "string[]" },
  ],
  outputs: [
    { name: "resolvedName", type: "string" },
    { name: "resolver", type: "address" },
    { name: "reverseResolver", type: "address" },
  ],
}] as const;

const ENS_RESOLVE_ABI = [{
  name: "resolveWithGateways",
  type: "function",
  stateMutability: "view",
  inputs: [
    { name: "name", type: "bytes" },
    { name: "data", type: "bytes" },
    { name: "gateways", type: "string[]" },
  ],
  outputs: [
    { name: "", type: "bytes" },
    { name: "resolver", type: "address" },
  ],
}] as const;

interface BatchResult {
  status: "success" | "failure";
  result?: unknown;
}

export interface BatchEnsIdentity {
  name: string | null;
  avatar: string | null;
}

function successfulResult(results: readonly BatchResult[], index: number): unknown {
  const result = results[index];
  return result?.status === "success" ? result.result : null;
}

function stringResult(results: readonly BatchResult[], index: number): string | null {
  const result = successfulResult(results, index);
  return typeof result === "string" && result.length > 0 ? result : null;
}

function normalizedEnsAvatarCall(name: string) {
  const normalizedName = normalize(name);
  return {
    address: ENS_UNIVERSAL_RESOLVER_ADDRESS,
    abi: ENS_RESOLVE_ABI,
    functionName: "resolveWithGateways" as const,
    args: [
      toHex(packetToBytes(normalizedName)),
      encodeFunctionData({
        abi: L2ResolverAbi,
        functionName: "text",
        args: [namehash(normalizedName), "avatar"],
      }),
      [LOCAL_BATCH_GATEWAY_URL],
    ] as const,
  };
}

function decodeEnsAvatarRecord(value: unknown): string | null {
  if (!Array.isArray(value) || typeof value[0] !== "string" || value[0] === "0x") return null;
  try {
    const record = decodeFunctionResult({
      abi: L2ResolverAbi,
      functionName: "text",
      data: value[0] as Hex,
    });
    return typeof record === "string" && record.length > 0 ? record : null;
  } catch {
    return null;
  }
}

interface VerifiedName {
  name: string;
  gweiId?: bigint;
}

async function verifyRegistryNames(
  client: Awaited<ReturnType<typeof getMainnetNameServiceClient>>,
  address: Address,
  reverse: readonly BatchResult[],
  isNeeded: () => boolean,
): Promise<VerifiedName | null> {
  const candidates = [
    { registry: WEI_CONTRACT, suffix: ".wei", name: stringResult(reverse, 1) },
    { registry: GWEI_CONTRACT, suffix: ".gwei", name: stringResult(reverse, 2) },
  ].flatMap(({ registry, suffix, name: raw }) => {
    const name = sanitizeResolvedName(raw);
    if (!name || name.includes("@") || !name.trim().toLowerCase().endsWith(suffix)) return [];
    const normalized = normalizeWeiName(name);
    return normalized ? [{ registry, name, fullName: normalized.fullName }] : [];
  });
  const rawXns = stringResult(reverse, 3);
  const xns = rawXns && isXnsName(rawXns) ? rawXns : null;
  if (!isNeeded()) throw new Error("Identity lookup cancelled");
  if (!candidates.length) {
    if (!xns) return null;
    const resolved = await resolveXnsAddress(xns).catch(() => null);
    return resolved?.toLowerCase() === address.toLowerCase() ? { name: xns } : null;
  }

  // XNS can resolve immediately. WNS and GNS need their token IDs first.
  const first = await client.multicall({
    multicallAddress: MULTICALL3_ADDRESS, allowFailure: true,
    contracts: [
      ...candidates.map(({ registry, fullName }) => ({
        address: registry, abi: WEI_ABI, functionName: "computeId" as const, args: [fullName] as const,
      })),
      ...(xns ? [{ ...xnsRegistry, functionName: "getAddress" as const, args: [xns] as const }] : []),
    ],
  }).catch(() => []);
  const tokens = candidates.flatMap((candidate, index) => {
    const id = successfulResult(first, index);
    return typeof id === "bigint" && id !== 0n ? [{ ...candidate, id }] : [];
  });
  if (!isNeeded()) throw new Error("Identity lookup cancelled");
  const resolved = tokens.length ? await client.multicall({
    multicallAddress: MULTICALL3_ADDRESS, allowFailure: true,
    contracts: tokens.map(({ registry, id }) => ({
      address: registry, abi: WEI_ABI, functionName: "resolve" as const, args: [id] as const,
    })),
  }).catch(() => []) : [];

  // A failed subcall must not shift the association between name, registry and ID.
  const matches = (value: string | null) => value && value !== zeroAddress && value.toLowerCase() === address.toLowerCase();
  const winner = tokens.find((_, index) => matches(stringResult(resolved, index)));
  if (winner) return { name: winner.name, gweiId: winner.registry === GWEI_CONTRACT ? winner.id : undefined };
  return xns && matches(stringResult(first, candidates.length)) ? { name: xns } : null;
}

async function resolvePrimaryName(
  address: Address,
  hint: string | undefined,
  chainId: number,
  isNeeded: () => boolean,
): Promise<VerifiedName | null> {
  async function verify(candidate: string | null | undefined) {
    if (!isNeeded()) throw new Error("Identity lookup cancelled");
    const name = sanitizeResolvedName(candidate);
    if (!name || name.includes("@")) return null;
    return await isNameForAddress(name, address, chainId) ? name : null;
  }

  const known = await verify(hint);
  if (known) return { name: known };

  const [mainnetClient, baseClient] = await Promise.all([
    getMainnetNameServiceClient(),
    getBaseNameServiceClient(),
  ]);
  const mainnetCalls = [
    {
      address: ENS_UNIVERSAL_RESOLVER_ADDRESS,
      abi: ENS_REVERSE_ABI,
      functionName: "reverseWithGateways" as const,
      args: [address, ensCoinType(chainId), [LOCAL_BATCH_GATEWAY_URL]] as const,
    },
    { address: WEI_CONTRACT as Address, abi: WEI_ABI, functionName: "reverseResolve" as const, args: [address] as const },
    { address: GWEI_CONTRACT as Address, abi: WEI_ABI, functionName: "reverseResolve" as const, args: [address] as const },
    // Only Ethereum profiles include XNS. Keep network-specific lookups pinned.
    ...(chainId === 1 ? [{ ...xnsRegistry, functionName: "getName" as const, args: [address] as const }] : []),
  ];
  const baseCalls = [{
    address: BASENAME_L2_RESOLVER_ADDRESS,
    abi: L2ResolverAbi,
    functionName: "name" as const,
    args: [convertReverseNodeToBytes(address, 8453)] as const,
  }];

  const [mainnetResults, baseResults] = await Promise.all([
    mainnetClient.multicall({ contracts: mainnetCalls, allowFailure: true, multicallAddress: MULTICALL3_ADDRESS }).catch(() => []),
    baseClient.multicall({ contracts: baseCalls, allowFailure: true, multicallAddress: MULTICALL3_ADDRESS }).catch(() => []),
  ]) as [BatchResult[], BatchResult[]];

  // Verify in priority order. A stale record must not hide a later match.
  const ens = successfulResult(mainnetResults, 0);
  const primary = await verify(Array.isArray(ens) ? ens[0] : null)
    ?? await getL2EnsName(address, chainId) // Already forward-verified by the registrar helper.
    ?? await verify(stringResult(baseResults, 0));
  if (primary) return { name: primary };

  const registry = await verifyRegistryNames(mainnetClient, address, mainnetResults, isNeeded);
  if (registry) return registry;

  if (!isNeeded()) throw new Error("Identity lookup cancelled");
  const mega = await verify(await getMegaName(address));
  return mega ? { name: mega } : null;
}

async function resolveAvatar({ name, gweiId }: VerifiedName): Promise<string | null> {
  if (isXnsName(name) || /\.wei$/iu.test(name)) return null;
  if (isMega(name)) return getNameAvatar(name);
  if (/\.base\.eth$/iu.test(name)) {
    const client = await getBaseNameServiceClient();
    const results = await client.multicall({
      multicallAddress: MULTICALL3_ADDRESS, allowFailure: true,
      contracts: [{ address: BASENAME_L2_RESOLVER_ADDRESS, abi: L2ResolverAbi, functionName: "text", args: [namehash(name), "avatar"] }],
    });
    return stringResult(results, 0);
  }
  if (/\.gwei$/iu.test(name)) {
    // A contact hint may have been verified outside the registry batch.
    if (!gweiId) return getNameAvatar(name);
    const client = await getMainnetNameServiceClient();
    const results = await client.multicall({
      multicallAddress: MULTICALL3_ADDRESS, allowFailure: true,
      contracts: [{ address: GWEI_CONTRACT, abi: GWEI_NAME_NFT_AVATAR_ABI, functionName: "text", args: [gweiId, "avatar"] }],
    });
    return stringResult(results, 0);
  }
  const client = await getMainnetNameServiceClient();
  const results = await client.multicall({
    multicallAddress: MULTICALL3_ADDRESS, allowFailure: true, contracts: [normalizedEnsAvatarCall(name)],
  });
  const record = decodeEnsAvatarRecord(successfulResult(results, 0));
  return record ? parseAvatarRecord(client, { record }) : null;
}

/** Every on-chain group belongs to exactly one address, including avatar follow-ups. */
export async function resolveEnsIdentityForAccount(
  address: Address,
  knownNames: ReadonlyMap<string, string> = new Map(),
  chainId = 1,
  onName?: (identity: BatchEnsIdentity) => void,
  isNeeded: () => boolean = () => true,
): Promise<BatchEnsIdentity> {
  const verified = await resolvePrimaryName(address, knownNames.get(address.toLowerCase()), chainId, isNeeded);
  if (!isNeeded()) throw new Error("Identity lookup cancelled");
  const name = verified?.name ?? null;
  onName?.({ name, avatar: null });
  const avatar = verified ? await resolveAvatar(verified).catch(() => null) : null;
  return { name, avatar };
}

/** Compatibility API: partition before constructing any calldata. */
export async function resolveEnsIdentitiesBatch(
  addresses: Address[],
  knownNames: ReadonlyMap<string, string> = new Map(),
  chainId = 1,
): Promise<Map<string, BatchEnsIdentity>> {
  const unique = [...new Map(addresses.map((address) => [address.toLowerCase(), address])).values()];
  const results = new Map<string, BatchEnsIdentity>();
  // Bounded across accounts; parallel service calls inside one account remain fast.
  for (let offset = 0; offset < unique.length; offset += 2) {
    await Promise.all(unique.slice(offset, offset + 2).map(async (address) => {
      results.set(address.toLowerCase(), await resolveEnsIdentityForAccount(address, knownNames, chainId));
    }));
  }
  return results;
}
