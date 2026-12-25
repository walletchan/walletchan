import { isPolygonPolAlias } from "@walletchan/shared/polygonPol";
import { erc20Abi, type Address } from "viem";
import { CHAIN_REGISTRY } from "@/constants/chainRegistry";
import { getStoredResolvedChainById } from "@/lib/chains";
import {
  NATIVE_TOKEN_ADDRESS,
  TOKEN_METADATA_CACHE_TTL_MS,
} from "./constants";
import { getPimlicoFeeToken } from "../feePayment/tokens";
import { rpcFailureReason } from "../network/rpcDiagnostics";
import { MULTICALL3_ADDRESS } from "../simulation/constants";
import { createSwapPublicClient } from "./rpcClient";
import type { TokenInfo } from "./types";

const TOKEN_INFO_CACHE_PREFIX = "tokenInfo:";
const NATIVE_CURRENCY_INFO: Record<number, TokenInfo> = {};
for (const chain of CHAIN_REGISTRY) {
  NATIVE_CURRENCY_INFO[chain.chainId] = chain.nativeCurrency;
}

interface CachedTokenInfo {
  data: TokenInfo;
  fetchedAt: number;
}

export function tokenInfoCacheKey(chainId: number, address: string): string {
  return `${TOKEN_INFO_CACHE_PREFIX}${chainId}:${address.toLowerCase()}`;
}

const inflightTokenInfo = new Map<string, Promise<TokenInfo | null>>();

export async function fetchTokenInfo(
  tokenAddress: string,
  chainId: number,
): Promise<TokenInfo | null> {
  if (
    isPolygonPolAlias(chainId, tokenAddress) ||
    tokenAddress.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase() ||
    tokenAddress === "0x0000000000000000000000000000000000000000"
  ) {
    if (NATIVE_CURRENCY_INFO[chainId]) return NATIVE_CURRENCY_INFO[chainId];
    const customChain = await getStoredResolvedChainById(chainId);
    if (customChain?.nativeCurrency) return customChain.nativeCurrency;
    return { name: "Ether", symbol: "ETH", decimals: 18 };
  }

  const cacheKey = tokenInfoCacheKey(chainId, tokenAddress);
  const stored = await chrome.storage.local.get(cacheKey);
  const cached = stored[cacheKey] as CachedTokenInfo | undefined;
  if (
    cached &&
    Date.now() - cached.fetchedAt < TOKEN_METADATA_CACHE_TTL_MS
  ) {
    return cached.data;
  }

  const inflight = inflightTokenInfo.get(cacheKey);
  if (inflight) return inflight;

  const promise = fetchTokenInfoOnchain(tokenAddress, chainId)
    .then(async (data) => {
      if (data) {
        try {
          await chrome.storage.local.set({
            [cacheKey]: { data, fetchedAt: Date.now() } satisfies CachedTokenInfo,
          });
        } catch {
          // Cache writes are best-effort; live RPC data is still usable.
        }
      }
      return data;
    })
    .finally(() => {
      inflightTokenInfo.delete(cacheKey);
    });
  inflightTokenInfo.set(cacheKey, promise);
  return promise;
}

async function fetchTokenInfoOnchain(
  tokenAddress: string,
  chainId: number,
): Promise<TokenInfo | null> {
  const client = await createSwapPublicClient(chainId);
  if (!client) return null;

  const address = tokenAddress as Address;
  const contracts = [
    { address, abi: erc20Abi, functionName: "name" },
    { address, abi: erc20Abi, functionName: "symbol" },
    { address, abi: erc20Abi, functionName: "decimals" },
  ] as const;
  // Limit the changed msg.sender to known tokens. Unknown contracts keep
  // their independent calls and cannot influence each other's metadata.
  if (getPimlicoFeeToken(chainId, address)) {
    try {
      const [name, symbol, decimals] = await client.multicall({
        contracts, multicallAddress: MULTICALL3_ADDRESS, allowFailure: false,
      });
      return { name, symbol, decimals };
    } catch (error) {
      // A fork may lack Multicall3. Don't fan out after a transport failure.
      if (rpcFailureReason(error)) return null;
    }
  }
  try {
    const [name, symbol, decimals] = await Promise.all([
      client.readContract(contracts[0]),
      client.readContract(contracts[1]),
      client.readContract(contracts[2]),
    ]);
    return { name, symbol, decimals };
  } catch {
    return null;
  }
}
