import { createPublicClient, type Transport } from "viem";
import { secureHttpTransport } from "../network/rpcClient";
import { RpcEndpointError, rpcFailureReason } from "../network/rpcDiagnostics";
import { SWAP_RPC_TIMEOUT_MS } from "../swap/constants";

// One queue for every bundle tab, including concurrent reads during Safe verification.
export function bundleQueue() {
  let tail = Promise.resolve();
  let next = 0;
  let cooldown = 0;
  return function schedule<T>(read: () => Promise<T>): Promise<T> {
    const task = tail.then(async () => {
      if (Date.now() < cooldown) throw new RpcEndpointError("rateLimit");
      const wait = next - Date.now();
      if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
      try {
        return await read();
      } catch (error) {
        if (rpcFailureReason(error) === "rateLimit") cooldown = Date.now() + 60_000;
        throw error;
      } finally {
        next = Date.now() + 500;
      }
    });
    tail = task.then(() => undefined, () => undefined);
    return task;
  };
}

const schedule = bundleQueue();

export function bundleClient(url: string) {
  const http = secureHttpTransport(url, { retryCount: 0, timeout: SWAP_RPC_TIMEOUT_MS },
    { chainId: 8453, priority: "portfolio" });
  const transport: Transport = options => {
    const base = http(options);
    return {
      ...base,
      request: ((args, opts) => schedule(() => base.request(args, opts))) as typeof base.request,
    };
  };
  return createPublicClient({ transport });
}

// Store only successful individual reads in worker memory. A failed refresh
// never extends an expired result. Concurrent checks share the same promise.
export function recentReads<T>(ttl: number) {
  const cache = new Map<string, { value: T; until: number }>();
  const pending = new Map<string, Promise<T>>();
  return (key: string, load: () => Promise<T>): Promise<T> => {
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return Promise.resolve(hit.value);
    const existing = pending.get(key);
    if (existing) return existing;
    const request = load().then(value => {
      cache.delete(key);
      if (cache.size >= 256) cache.delete(cache.keys().next().value!);
      cache.set(key, { value, until: Date.now() + ttl });
      return value;
    }).finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  };
}
