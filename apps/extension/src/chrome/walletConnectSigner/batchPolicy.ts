import { toHex } from "viem";
import type { WalletSendCallsParams } from "../erc5792Types";

export type RemoteMode = "atomic" | "native" | "sequential";

export function atomicSupport(result: unknown, chainId: number) {
  const caps = result as Record<string, { atomic?: { status?: unknown } }> | null;
  return (caps?.[toHex(chainId)]?.atomic ?? caps?.["0x0"]?.atomic)?.status === "supported";
}

export function remoteMode(params: WalletSendCallsParams, native: boolean, atomic: boolean): RemoteMode {
  if (params.atomicRequired !== undefined && typeof params.atomicRequired !== "boolean") {
    throw new Error("Invalid atomic requirement");
  }
  for (const { capabilities } of [params, ...params.calls]) {
    if (capabilities !== undefined && (!capabilities || typeof capabilities !== "object" ||
        Array.isArray(capabilities) || Object.values(capabilities).some(value => value?.optional !== true))) {
      throw new Error("Required batch capabilities are unavailable");
    }
  }
  if (params.atomicRequired && (!native || !atomic)) throw new Error("Atomic execution unavailable");
  return native ? atomic ? "atomic" : "native" : "sequential";
}

// Forward reviewed fields only. The local bundle ID belongs to the originating dapp.
export function remoteCalls(params: WalletSendCallsParams, address: string, chainId: number, atomic: boolean) {
  return {
    version: "2.0.0", chainId: toHex(chainId), from: address, atomicRequired: atomic,
    calls: params.calls.map(({ to, data, value }) => ({ to, data: data ?? "0x", value: toHex(BigInt(value ?? 0)) })),
  };
}

export function remoteId(response: unknown) {
  const id = typeof response === "string" ? response : (response as { id?: unknown })?.id;
  if (typeof id !== "string" || !id.length || id.length > 1024) throw new Error("Missing bundle ID. Check your wallet before retrying.");
  return id;
}

export function remoteStatus(response: unknown, id: string, chainId: number, atomic: boolean, count: number) {
  const result = response as { id: string; chainId: string; status: number; atomic: boolean; receipts?: {transactionHash: string}[] };
  if (result?.id !== id || result.chainId?.toLowerCase() !== toHex(chainId) ||
      typeof result.atomic !== "boolean" || (atomic && !result.atomic) ||
      ![100, 200, 400, 500, 600].includes(result.status)) throw new Error("Unexpected bundle status");
  const receipts = result.receipts ?? [];
  if (!Array.isArray(receipts) || receipts.length > count || (result.status === 200 && !receipts.length)) {
    throw new Error("Invalid bundle receipts");
  }
  const hashes = receipts.map(r => r?.transactionHash);
  if (hashes.some(h => typeof h !== "string" || !/^0x[a-f0-9]{64}$/i.test(h)) ||
      new Set(hashes).size !== hashes.length) throw new Error("Invalid bundle hashes");
  return { status: result.status, atomic: result.atomic, hashes };
}
