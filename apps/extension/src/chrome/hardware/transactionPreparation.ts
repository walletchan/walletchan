import type { Chain, TransactionSerializable } from "viem";
import { VIEM_CHAINS, RPC_URLS, buildCustomViemChain } from "@/constants/chainRegistry";
import { getStoredResolvedChainById } from "@/lib/chains";

export async function resolveSigningChain(chainId: number): Promise<{ chain: Chain; rpcUrl: string }> {
  const resolved = await getStoredResolvedChainById(chainId);
  const rpcUrl = resolved?.rpcUrl || RPC_URLS[chainId];
  if (!rpcUrl) throw new Error(`No RPC URL configured for chain ${chainId}.`);
  const chain = VIEM_CHAINS[chainId] || buildCustomViemChain(
    chainId,
    resolved?.name || `Chain ${chainId}`,
    rpcUrl,
    resolved?.nativeCurrency,
    resolved?.explorer || undefined,
  );
  return { chain, rpcUrl };
}

export function stripPreparedContext(prepared: Record<string, unknown>): TransactionSerializable {
  const transaction = { ...prepared };
  delete transaction.account;
  delete transaction.chain;
  delete transaction.from;
  return transaction as TransactionSerializable;
}
