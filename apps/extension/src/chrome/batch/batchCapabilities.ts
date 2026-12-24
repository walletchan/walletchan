import { isGridPlus7702Disabled } from "../gridplus/executionPolicy";
import { getAccountById as getCurrentAccountById } from "../accounts/repository";
import { ALLOWED_CHAIN_IDS, EIP7702_DISCOVERY_CHAIN_IDS } from "../../constants/chainRegistry";
import { BANKR_SUPPORTED_CHAIN_IDS } from "../../constants/networks";
import {
  getResolvedChains,
  getStoredNetworksInfo,
} from "../../lib/chains";
import {
  hasDefaultDelegateForChain,
  resolveActiveDelegate,
} from "../../utils/delegationResolution";
import { getActiveAccount } from "../accountStorage";
import type { Account } from "../types";
import { getAccountTypeCapabilities, supportsEoa7702Execution } from "../hardware/accountCapabilities";
import { getSafeAccountRecord } from "../safe/accountRepository";
import { isSafeFeatureEnabled } from "../safe/featurePolicy";

const ATOMIC_SUPPORTED_CAP = {
  atomic: { status: "supported" },
  atomicBatch: { supported: true },
} as const;

// Dapps can ask for overlapping chain sets during connect. Only share an
// outstanding capability probe. Intake and signing always resolve independently.
const probes = new Map<string, Promise<boolean>>();

function probeAtomic(params: Parameters<typeof resolveActiveDelegate>[0]) {
  const key = JSON.stringify([params.accountId, params.accountAddress, params.chainId, params.rpcUrl]);
  const pending = probes.get(key);
  if (pending) return pending;
  const probe = resolveActiveDelegate(params)
    .then(result => !!result.delegate, () => false)
    .finally(() => probes.delete(key));
  probes.set(key, probe);
  return probe;
}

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
  const chains = getResolvedChains(await getStoredNetworksInfo());
  const hiddenChainIds = new Set(chains.filter(chain => chain.hidden).map(chain => chain.chainId));
  const shouldEmit = (chainId: number, hexChainId: `0x${string}`) => {
    if (hiddenChainIds.has(chainId)) return false;
    return !(
      chainIds &&
      chainIds.length > 0 &&
      !chainIds.includes(hexChainId)
    );
  };

  if (account?.type === "walletConnect" && !account.compromised) {
    const { atomicChains } = await import("../walletConnectSigner/capabilities");
    const ids = chains.map(c => c.chainId).filter(id => ALLOWED_CHAIN_IDS.has(id) && shouldEmit(id, toHexChainId(id)));
    for (const id of await atomicChains(account, ids).catch(() => [])) {
      capabilities[toHexChainId(id)] = { ...ATOMIC_SUPPORTED_CAP };
    }
    return capabilities;
  }

  if (account?.type === "safeBunker" && shouldEmit(account.chainId, toHexChainId(account.chainId))) capabilities[toHexChainId(account.chainId)] = { ...ATOMIC_SUPPORTED_CAP };

  if (account?.type === "bankr") {
    emitSupportedChains(
      capabilities,
      BANKR_SUPPORTED_CHAIN_IDS,
      shouldEmit,
    );
  }

  if (supportsEoa7702Execution(account?.type)) {
    // Only probe intake chains where an EOA can have a delegation.
    const candidates = chains.filter(({ chainId, rpcUrl }) =>
      rpcUrl && EIP7702_DISCOVERY_CHAIN_IDS.has(chainId) && shouldEmit(chainId, toHexChainId(chainId))
    );
    const supported = await Promise.all(candidates.map(({ chainId, rpcUrl }) => {
      // The first atomic batch can carry the authorization itself. Discovery
      // does not decide whether to reuse, install or replace a delegate.
      if (hasDefaultDelegateForChain(chainId)) return true;
      return probeAtomic({
        accountId: account.id,
        accountAddress: account.address as `0x${string}`,
        chainId,
        rpcUrl,
        includeCustomDelegate: false,
      });
    }));
    candidates.forEach(({ chainId }, index) => {
      if (supported[index]) capabilities[toHexChainId(chainId)] = { ...ATOMIC_SUPPORTED_CAP };
    });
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
