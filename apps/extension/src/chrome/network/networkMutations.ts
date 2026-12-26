import {
  getResolvedChainById,
  getVisibleChains,
  normalizeNetworksInfo,
  type ChainAccountType,
} from "@/lib/chains";
import type { NetworkEntry } from "@/types";
import { withStorageLock } from "../storageLock";
import { cleanChainName, cleanNetworkEntry } from "./customNetworkValidation";
import { removeNetworkRpcUrls } from "./rpcHistoryRepository";
import { builtInRpcUpdate, reconcileNetworkRpcEndpoints } from "./networkRpcMutation";
import {
  failure,
  findChainNameById,
  getFallbackChainName,
  type NetworkMutationResult,
} from "./networkPolicy";
import {
  getNetworkState,
  NETWORKS_INFO_LOCK_KEY,
  writeNetworkState,
} from "./networkRepository";

export type { NetworkMutationResult } from "./networkPolicy";
export async function ensureNetworksInfo(): Promise<NetworkMutationResult> {
  return withStorageLock(NETWORKS_INFO_LOCK_KEY, async () => {
    try {
      const state = await getNetworkState();
      const normalized = state.networksInfo;
      const chainNameChanged = state.storedChainName !== state.chainName;
      if (
        !state.storedNetworksInfo ||
        JSON.stringify(state.storedNetworksInfo) !== JSON.stringify(normalized) ||
        chainNameChanged
      ) {
        await writeNetworkState(
          normalized,
          chainNameChanged && state.chainName
            ? { chainName: state.chainName }
            : {},
        );
      }
      return {
        success: true,
        networksInfo: normalized,
        chainName: state.chainName || getFallbackChainName(normalized, null) || "Base",
        chainId: getVisibleChains(normalized)[0]?.chainId ?? 8453,
      };
    } catch (error) {
      return failure(error);
    }
  });
}

export async function addNetworkIfMissing({
  chainName,
  entry,
  rpcEndpoints,
  switchIfSupportedForAccountType,
  requestOrigin,
}: {
  chainName: unknown;
  entry: unknown;
  rpcEndpoints?: unknown;
  switchIfSupportedForAccountType?: ChainAccountType | null;
  /** Trusted sender origin for a dapp-proposed network. */
  requestOrigin?: string;
}): Promise<NetworkMutationResult> {
  return withStorageLock(NETWORKS_INFO_LOCK_KEY, async () => {
    try {
      const name = cleanChainName(chainName);
      const cleanedEntry = cleanNetworkEntry(entry, requestOrigin);
      const { networksInfo } = await getNetworkState();
      const existingName = findChainNameById(networksInfo, cleanedEntry.chainId);

      if (networksInfo[name] && networksInfo[name].chainId !== cleanedEntry.chainId) {
        return failure(`Chain name "${name}" already exists.`, networksInfo);
      }

      const nextNetworksInfo = existingName
        ? networksInfo
        : normalizeNetworksInfo({
            ...networksInfo,
            [name]: {
              ...cleanedEntry,
              isCustom: true,
            },
          });

      const resolvedName = existingName || name;
      const resolvedChain = getResolvedChainById(
        cleanedEntry.chainId,
        nextNetworksInfo,
      );
      const shouldSwitch =
        switchIfSupportedForAccountType !== undefined &&
        (switchIfSupportedForAccountType !== "bankr" ||
          resolvedChain?.isBankrSupported === true);

      if (!existingName && rpcEndpoints !== undefined) {
        await reconcileNetworkRpcEndpoints({
          current: cleanedEntry,
          savedChainId: cleanedEntry.chainId,
          savedRpcUrl: cleanedEntry.rpcUrl,
          requestedRpcEndpoints: rpcEndpoints,
        });
      }

      const normalized = existingName
        ? nextNetworksInfo
        : await writeNetworkState(nextNetworksInfo, shouldSwitch ? { chainName: resolvedName } : {});

      if (existingName && shouldSwitch) {
        await chrome.storage.sync.set({ chainName: resolvedName });
      }

      return {
        success: true,
        networksInfo: normalized,
        chainName: resolvedName,
        chainId: cleanedEntry.chainId,
        existed: !!existingName,
        shouldSwitch,
      };
    } catch (error) {
      return failure(error);
    }
  });
}

export async function updateNetworkEntry({
  chainName,
  nextChainName,
  rescueSubmission,
  swapSubmission,
  entry,
  rpcEndpoints,
  rpcUrls,
}: {
  chainName: unknown;
  nextChainName: unknown;
  rescueSubmission?: unknown;
  swapSubmission?: unknown;
  entry: unknown;
  rpcEndpoints?: unknown;
  /** Released compatibility input for older Settings pages. */
  rpcUrls?: unknown;
}): Promise<NetworkMutationResult> {
  return withStorageLock(NETWORKS_INFO_LOCK_KEY, async () => {
    try {
      const currentName = cleanChainName(chainName);
      const requestedNextName = cleanChainName(nextChainName);
      const cleanedEntry = cleanNetworkEntry(entry);
      const { networksInfo, chainName: activeChainName } = await getNetworkState();
      const current = networksInfo[currentName];

      if (!current) {
        return failure("Network not found.", networksInfo);
      }

      const isCustom = current.isCustom === true;
      const savedName = isCustom ? requestedNextName : currentName;
      const savedChainId = isCustom ? cleanedEntry.chainId : current.chainId;
      const existingByName = networksInfo[savedName];

      if (savedName !== currentName && existingByName) {
        return failure(`Chain name "${savedName}" already exists.`, networksInfo);
      }

      const existingByChainId = findChainNameById(networksInfo, savedChainId);
      if (existingByChainId && existingByChainId !== currentName) {
        return failure(
          `Chain ID ${savedChainId} already exists as "${existingByChainId}".`,
          networksInfo,
        );
      }

      const requestedRpcEndpoints = rpcEndpoints ?? rpcUrls;
      await reconcileNetworkRpcEndpoints({
        current,
        savedChainId,
        savedRpcUrl: cleanedEntry.rpcUrl,
        requestedRpcEndpoints,
      });

      const savedEntry: NetworkEntry = isCustom
        ? {
            ...cleanedEntry,
            isCustom: true,
            hidden: current.hidden,
          }
        : builtInRpcUpdate(current, cleanedEntry, entry, rescueSubmission, swapSubmission);

      const nextNetworksInfo = { ...networksInfo };
      if (savedName !== currentName) {
        delete nextNetworksInfo[currentName];
      }
      nextNetworksInfo[savedName] = savedEntry;

      const updates =
        activeChainName === currentName && savedName !== currentName
          ? { chainName: savedName }
          : {};
      const normalized = await writeNetworkState(nextNetworksInfo, updates);

      return {
        success: true,
        networksInfo: normalized,
        chainName: savedName,
        chainId: savedEntry.chainId,
      };
    } catch (error) {
      return failure(error);
    }
  });
}

export async function setNetworkHiddenState({
  chainName,
  hidden,
  activeAccountType,
}: {
  chainName: unknown;
  hidden: unknown;
  activeAccountType?: ChainAccountType | null;
}): Promise<NetworkMutationResult> {
  return updateNetworkVisibility(chainName, hidden === true ? "hide" : "show", activeAccountType);
}

export async function deleteNetworkEntry({
  chainName,
  activeAccountType,
}: {
  chainName: unknown;
  activeAccountType?: ChainAccountType | null;
}): Promise<NetworkMutationResult> {
  return updateNetworkVisibility(chainName, "delete", activeAccountType);
}

async function updateNetworkVisibility(
  chainName: unknown,
  action: "hide" | "show" | "delete",
  activeAccountType?: ChainAccountType | null,
): Promise<NetworkMutationResult> {
  return withStorageLock(NETWORKS_INFO_LOCK_KEY, async () => {
    try {
      const name = cleanChainName(chainName);
      const { networksInfo, chainName: activeChainName } = await getNetworkState();
      const current = networksInfo[name];

      if (!current) {
        return failure("Network not found.", networksInfo);
      }
      if (action === "delete" && current.isCustom !== true) {
        return failure("Built-in chains cannot be deleted.", networksInfo);
      }

      const nextNetworksInfo = { ...networksInfo };
      if (action === "delete") {
        delete nextNetworksInfo[name];
      } else {
        nextNetworksInfo[name] = {
          ...current,
          hidden: action === "hide" ? true : undefined,
        };
      }
      const normalizedNext = normalizeNetworksInfo(nextNetworksInfo);

      let fallbackChainName: string | null = null;
      if (action !== "show" && activeChainName === name) {
        fallbackChainName = getFallbackChainName(
          normalizedNext,
          activeAccountType,
          name,
        );
        if (!fallbackChainName) {
          return failure(
            "This is the last visible chain for the current account.",
            networksInfo,
          );
        }
      }

      const normalized = await writeNetworkState(
        normalizedNext,
        fallbackChainName ? { chainName: fallbackChainName } : {},
      );
      if (action === "delete") {
        await removeNetworkRpcUrls(current.chainId).catch(() => undefined);
      }

      return {
        success: true,
        networksInfo: normalized,
        chainName: name,
        chainId: current.chainId,
        fallbackChainName: fallbackChainName ?? undefined,
      };
    } catch (error) {
      return failure(error);
    }
  });
}
