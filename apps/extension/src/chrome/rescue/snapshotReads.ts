import { createPublicClient, type PublicClient } from "viem";
import { secureHttpTransport } from "../network/rpcClient";
import { RpcEndpointError } from "../network/rpcDiagnostics";

// This stores transport capability only. Never reuse account state across
// reviews or between a review and confirmation, even in the same block.
const singleOnly = new Map<string, number>();
const batchSize = 10;
const fallbackWidth = 3;

type Read<T> = (client: PublicClient) => Promise<T>;

// One group per transport. These are independent, read-only calls, not a
// Multicall3 execution: arbitrary token code must not share state or see
// a different msg.sender. Never use this helper for signed RPC payloads.
async function readGroup<T>(rpc: string, jobs: Read<T>[]) {
  let unsupported = false;
  let ids: Set<string>;
  const client = createPublicClient({
    cacheTime: 0,
    ccipRead: false,
    transport: secureHttpTransport(rpc, {
      timeout: 9000,
      retryCount: 0,
      batch: { batchSize, wait: 0 },
      onFetchRequest(_request, init) {
        const requests = JSON.parse(String(init.body));
        ids = new Set(requests.map((request: { id: number }) => String(request.id)));
      },
      async onFetchResponse(response) {
        // Viem can assign responses with unmatched IDs by position. Reject
        // missing, duplicated and unrelated IDs before decoding any results.
        const data = await response.clone().json().catch(() => null);
        const failure = Array.isArray(data) && data.length === 1 ? data[0] : data;
        const code = failure?.error?.code;
        if (response.status === 429 || code === -32005) throw new RpcEndpointError("rateLimit");
        if ((response.ok || response.status === 400) && (code === -32600 || code === -32700)) {
          unsupported = true;
          throw new RpcEndpointError("unsupported");
        }
        if (!response.ok) return;
        if (!Array.isArray(data) || data.length !== ids.size ||
            data.some((entry) => !entry || !ids.delete(String(entry.id)) ||
              (!entry.error && typeof entry.result !== "string")))
          throw new RpcEndpointError("invalid");
      },
    }),
  });
  try {
    return await Promise.all(jobs.map((read) => read(client)));
  } catch (error) {
    // Only an explicit whole-batch rejection gets a same-RPC singles path.
    // Never amplify rate limiting, per-call errors or malformed successes.
    if (!unsupported) throw error;
    if (singleOnly.size >= 32) singleOnly.clear();
    singleOnly.set(rpc, Date.now() + 5 * 60_000);
    return null;
  }
}

export async function snapshotReads<T extends unknown[]>(
  rpc: string,
  single: PublicClient,
  jobs: { [K in keyof T]: Read<T[K]> },
): Promise<T> {
  const results: unknown[] = [];
  while (results.length < jobs.length) {
    const group = jobs.slice(results.length, results.length + batchSize);
    const canBatch = group.length > 1 && (singleOnly.get(rpc) ?? 0) <= Date.now();
    const values = canBatch ? await readGroup(rpc, group) : null;
    results.push(...(values ?? await Promise.all(group.slice(0, fallbackWidth).map((read) => read(single)))));
  }
  return results as T;
}
