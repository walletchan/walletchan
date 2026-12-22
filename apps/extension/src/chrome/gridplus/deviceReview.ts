import { type Abi, type AbiFunction, type Hex } from "viem";
import { fetchContractAbi } from "../../lib/decoder/fetchAbi";
import { resolveProxyImplementation } from "../network/proxyResolver";
import { decodeErc7821Batch, ERC7821_ABI, looksLikeErc7821SelfBatch } from "../../lib/erc7821Decode";
import { encodeBatchCalls } from "../batch/batchTxEncoding";
import { MAX_INNER_CALLS, MAX_NESTED_DEPTH, GRIDPLUS_EVM_MAX_BYTES, nestedCandidates, selectGridPlusDecoderAbi, type GridPlusNestedDecoder } from "./decoder";

export interface DeviceReview {
  chainId: number;
  from: string;
  to?: Hex | null;
  data: Hex;
  value: string;
  delegate?: string;
  nonce: number;
}

interface Resolution {
  abi: AbiFunction;
  implementation?: string;
  nested?: GridPlusNestedDecoder;
  batch?: { target: Hex; value: string; data: Hex; decoded?: Resolution }[];
}

async function metadata(chainId: number, address: Hex) {
  const result = await fetchContractAbi({ address, chainId, strictProxy: true });
  if (result.implementation) {
    const live = await resolveProxyImplementation(chainId, address, true);
    if (live?.implementation.toLowerCase() !== result.implementation) throw new Error("Proxy identity unavailable.");
  }
  return { abi: result.abi as Abi, implementation: result.implementation };
}

export async function resolveDeviceDecoder(tx: DeviceReview, canNest: boolean, lookup = metadata): Promise<Resolution | undefined> {
  if (!tx.to || tx.data.length > 2 + GRIDPLUS_EVM_MAX_BYTES * 2) return;
  const cache = new Map<string, ReturnType<typeof metadata>>();
  const load = (address: Hex) => {
    const key = address.toLowerCase();
    if (!cache.has(key)) cache.set(key, lookup(tx.chainId, address));
    return cache.get(key)!;
  };
  let remaining = MAX_INNER_CALLS;
  const resolve = async (target: Hex, data: Hex, depth: number): Promise<Resolution> => {
    const contract = await load(target);
    const abi = selectGridPlusDecoderAbi(contract.abi, data);
    const result: Resolution = { abi, implementation: contract.implementation };
    if (!canNest || depth >= MAX_NESTED_DEPTH) return result;
    const group = nestedCandidates(abi, target, data);
    if (!group || group.calls.length > remaining || group.target.toLowerCase() === tx.from.toLowerCase()) return result;
    remaining -= group.calls.length;
    try {
      const calls: GridPlusNestedDecoder["calls"] = [];
      for (const bytes of group.calls) {
        const child = await resolve(group.target, bytes, depth + 1);
        calls.push({ data: bytes, abi: child.abi, nested: child.nested });
      }
      result.nested = { ...group, calls, implementation: (await load(group.target)).implementation };
    } catch {
      // Keep this whole bytes group opaque if even one sibling cannot be bound.
    }
    return result;
  };

  if (tx.to.toLowerCase() !== tx.from.toLowerCase()) return resolve(tx.to, tx.data, 0);
  if (!looksLikeErc7821SelfBatch(tx) || BigInt(tx.value) !== 0n) return;
  const calls = decodeErc7821Batch(tx.data);
  // History also accepts opData. Signing only describes the exact plain encoding we emit.
  if (!calls?.length || calls.length > remaining ||
      encodeBatchCalls(calls, tx.from).data.toLowerCase() !== tx.data.toLowerCase()) return;
  remaining -= calls.length;
  const batch: NonNullable<Resolution["batch"]> = [];
  for (const call of calls) {
    const target = call.to as Hex;
    const data = call.data ?? "0x";
    const decoded = data !== "0x" ? await resolve(target, data, 1).catch(() => undefined) : undefined;
    batch.push({ target, data, value: BigInt(call.value ?? 0).toString(), decoded });
  }
  // The ABI tuple array inside executionData has no selector. Only the outer
  // execute definition goes to the SDK. Pin the inner calls for the metadata recheck.
  return { abi: ERC7821_ABI[0], batch };
}

/** Approval applies to one immutable prepared envelope. Metadata drift invalidates it. */
export async function reviewDeviceCall(
  tx: DeviceReview, canNest: boolean, guard: () => Promise<void>,
  resolve = resolveDeviceDecoder,
  preflight?: (decoder: Resolution) => Promise<void>,
) {
  const resolved = await resolve(tx, canNest).catch(() => undefined);
  const snapshot = JSON.stringify([tx, resolved]);
  await guard();
  if (resolved && preflight) {
    await preflight(resolved);
    await guard();
  }
  const recheck = async () => {
    await guard();
    const fresh = resolved ? await resolve(tx, canNest).catch(() => undefined) : undefined;
    if (snapshot !== JSON.stringify([tx, fresh])) throw new Error("GridPlus decoder changed. Review the transaction again.");
    await guard();
  };
  await recheck();
  return { decoderAbi: resolved?.abi, nested: resolved?.nested, allowRawCalldata: !resolved, recheck };
}
