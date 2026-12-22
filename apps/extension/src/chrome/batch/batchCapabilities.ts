import { isGridPlus7702Disabled } from "../gridplus/executionPolicy";
import { getAccountById as getCurrentAccountById } from "../accounts/repository";
import { ALLOWED_CHAIN_IDS } from "../../constants/chainRegistry";
import { BANKR_SUPPORTED_CHAIN_IDS } from "../../constants/networks";
import {
  getResolvedChains,
  getStoredNetworksInfo,
  getStoredResolvedChainById,
} from "../../lib/chains";
import {
  hasDefaultDelegateForChain,
  resolveActiveDelegate,
} from "../../utils/delegationResolution";
import { getActiveAccount } from "../accountStorage";
import { getAllDelegatesForAccount } from "../delegationStorage";
import type { Account } from "../types";
import { getAccountTypeCapabilities, supportsEoa7702Execution } from "../hardware/accountCapabilities";
import { getSafeAccountRecord } from "../safe/accountRepository";
import { isSafeFeatureEnabled } from "../safe/featurePolicy";

const ATOMIC_SUPPORTED_CAP = {
  atomic: { status: "supported" },
  atomicBatch: { supported: true },
} as const;

/** Advertise ERC-5792 capabilities for the exact connected account. */
export async function handleWalletGetCapabilities(
  address: string,
  chainIds?: `0x${string}`[],
  accountOverride?: Account,
): Promise<Record<string, any>> {
  const resolvedAccount = accountOverride ?? (await getActiveAccount());
  const account = resolvedAccount?.type === "gridplus" ? await getCurrentAccountById(resolvedAccount.id) : resolvedAccount;
  if (resolvedAccount?.type === "gridplus" && (account?.type !== "gridplus" || isGridPlus7702Disabled(account))) return {};
  if (
    address &&
    account?.address &&
    address.toLowerCase() !== account.address.toLowerCase()
  ) {
    return {};
  }
  if (
    account &&
    account.type !== "impersonator" &&
    !getAccountTypeCapabilities(account.type).erc5792Batch
  ) {
    return {};
  }

  const capabilities: Record<string, any> = {};
  const networksInfo = await getStoredNetworksInfo();
  const hiddenChainIds = new Set<number>();
  for (const chain of getResolvedChains(networksInfo)) {
    if (chain.hidden) hiddenChainIds.add(chain.chainId);
  }
  const shouldEmit = (chainId: number, hexChainId: `0x${string}`) => {
    if (hiddenChainIds.has(chainId)) return false;
    return !(
      chainIds &&
      chainIds.length > 0 &&
      !chainIds.includes(hexChainId)
    );
  };

  if (account?.type === "safeBunker" && shouldEmit(account.chainId, toHexChainId(account.chainId))) capabilities[toHexChainId(account.chainId)] = { ...ATOMIC_SUPPORTED_CAP };

  if (account?.type === "bankr") {
    emitSupportedChains(
      capabilities,
      BANKR_SUPPORTED_CHAIN_IDS,
      shouldEmit,
    );
  }

  if (
    supportsEoa7702Execution(account?.type)
  ) {
    const candidateSet = new Set<number>(ALLOWED_CHAIN_IDS);
    for (const chain of getResolvedChains(networksInfo)) {
      if (
        !chain.hidden &&
        hasDefaultDelegateForChain(chain.chainId)
      ) {
        candidateSet.add(chain.chainId);
      }
    }
    const optedInDelegates = await getAllDelegatesForAccount(account.id);
    for (const chainIdValue of Object.keys(optedInDelegates)) {
      const chainId = Number(chainIdValue);
      if (Number.isFinite(chainId)) candidateSet.add(chainId);
    }

    const candidateChainIds = [...candidateSet].filter((chainId) => {
      const hexChainId = toHexChainId(chainId);
      // GridPlus must not advertise chains rejected by batchRequestIntake.
      return (account.type !== "gridplus" || ALLOWED_CHAIN_IDS.has(chainId)) && shouldEmit(chainId, hexChainId);
    });
    const probeResults = await Promise.all(
      candidateChainIds.map(async (chainId) => {
        const resolved = await getStoredResolvedChainById(chainId);
        if (!resolved?.rpcUrl) return { chainId, atomic: false };
        try {
          const result = await resolveActiveDelegate({
            accountId: account.id,
            accountAddress: account.address as `0x${string}`,
            chainId,
            rpcUrl: resolved.rpcUrl,
          });
          return { chainId, atomic: !!result.delegate };
        } catch {
          return { chainId, atomic: false };
        }
      }),
    );
    for (const { chainId, atomic } of probeResults) {
      if (atomic) capabilities[toHexChainId(chainId)] = {
        ...ATOMIC_SUPPORTED_CAP,
      };
    }
  }

  // View-only accounts advertise batching so dapps surface a review screen;
  // all signing paths still reject this account type.
  if (account?.type === "impersonator") {
    emitSupportedChains(capabilities, ALLOWED_CHAIN_IDS, shouldEmit);
  }
  if (account?.type === "safe" && isSafeFeatureEnabled("erc5792")) {
    const safe = await getSafeAccountRecord(account.id);
    if (safe) {
      for (const snapshot of Object.values(safe.chains)) {
        const hexChainId = toHexChainId(snapshot.chainId);
        if (
          ["approve", "quorumAvailable", "readyToExecute"].includes(snapshot.capability) &&
          shouldEmit(snapshot.chainId, hexChainId)
        ) {
          capabilities[hexChainId] = { ...ATOMIC_SUPPORTED_CAP };
        }
      }
    }
  }
  return capabilities;
}

function emitSupportedChains(
  capabilities: Record<string, any>,
  chainIds: Iterable<number>,
  shouldEmit: (chainId: number, hexChainId: `0x${string}`) => boolean,
): void {
  for (const chainId of chainIds) {
    const hexChainId = toHexChainId(chainId);
    if (shouldEmit(chainId, hexChainId)) {
      capabilities[hexChainId] = { ...ATOMIC_SUPPORTED_CAP };
    }
  }
}

function toHexChainId(chainId: number): `0x${string}` {
  return `0x${chainId.toString(16)}`;
}
