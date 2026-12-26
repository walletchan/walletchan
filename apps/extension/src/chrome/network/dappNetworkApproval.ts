import {
  getResolvedChainById,
  normalizeNetworksInfo,
  type ChainAccountType,
} from "@/lib/chains";
import { withStorageLock } from "../storageLock";
import { cleanChainName, cleanNetworkEntry } from "./customNetworkValidation";
import { reconcileNetworkRpcEndpoints } from "./networkRpcMutation";
import {
  failure,
  findChainNameById,
  type NetworkMutationResult,
} from "./networkPolicy";
import {
  getNetworkState,
  NETWORKS_INFO_LOCK_KEY,
  writeNetworkState,
} from "./networkRepository";

/**
 * Applies a user-approved EIP-3085 request without duplicating a known chain.
 * For an existing chain, only the selected RPC and visibility are changed;
 * WalletChan-owned identity and capability metadata remain authoritative.
 */
export async function approveDappNetworkRequest({
  chainName,
  entry,
  requestChainId,
  switchIfSupportedForAccountType,
  requestOrigin,
}: {
  chainName: unknown;
  entry: unknown;
  requestChainId: number;
  switchIfSupportedForAccountType: ChainAccountType | null;
  requestOrigin: string;
}): Promise<NetworkMutationResult> {
  return withStorageLock(NETWORKS_INFO_LOCK_KEY, async () => {
    try {
      const requestedName = cleanChainName(chainName);
      const requestedEntry = cleanNetworkEntry(entry, requestOrigin);
      const { networksInfo } = await getNetworkState();
      const existingName = findChainNameById(
        networksInfo,
        requestedEntry.chainId,
      );

      if (existingName && requestedEntry.chainId !== requestChainId) {
        return failure(
          `Chain ID ${requestedEntry.chainId} already exists as "${existingName}".`,
          networksInfo,
        );
      }

      const name = existingName || requestedName;
      if (!existingName && networksInfo[requestedName]) {
        return failure(
          `Chain name "${requestedName}" already exists.`,
          networksInfo,
        );
      }

      const current = existingName ? networksInfo[existingName] : undefined;
      if (current) {
        await reconcileNetworkRpcEndpoints({
          current,
          savedChainId: current.chainId,
          savedRpcUrl: requestedEntry.rpcUrl,
        });
      }
      const nextNetworksInfo = normalizeNetworksInfo({
        ...networksInfo,
        [name]: current
          ? {
              ...current,
              ...(current.chainId === 1 && current.rpcUrl !== requestedEntry.rpcUrl
                ? { rpcOnly: true }
                : {}),
              swapUseRpc: current.rpcUrl === requestedEntry.rpcUrl ? current.swapUseRpc : undefined,
              rescueUseRpc: current.rpcUrl === requestedEntry.rpcUrl
                ? current.rescueUseRpc
                : undefined,
              rpcUrl: requestedEntry.rpcUrl,
              hidden: undefined,
            }
          : { ...requestedEntry, isCustom: true },
      });
      const resolved = getResolvedChainById(
        requestedEntry.chainId,
        nextNetworksInfo,
      );
      const shouldSwitch =
        switchIfSupportedForAccountType !== "bankr" ||
        resolved?.isBankrSupported === true;
      const normalized = await writeNetworkState(
        nextNetworksInfo,
        shouldSwitch ? { chainName: name } : {},
      );
      return {
        success: true,
        networksInfo: normalized,
        chainName: name,
        chainId: requestedEntry.chainId,
        ...(existingName ? { existed: true } : {}),
        shouldSwitch,
      };
    } catch (error) {
      return failure(error);
    }
  });
}
