import { ETHEREUM_BACKUP_RPC, ETHEREUM_PRIMARY_RPC } from "@/constants/externalUrls";
import { getStoredNetworksInfo } from "@/lib/chains";
import { fetchTextBounded, HttpRequestTimeoutError } from "./boundedHttp";
import { RpcEndpointError } from "./rpcDiagnostics";
import { rpcPriority, rpcScheduler } from "./rpcScheduler";

export type WalletRead = { chainId: number; priority: "review" | "portfolio" };
const allowed = new Set([
  "eth_getBalance", "eth_getCode", "eth_blockNumber", "eth_getBlockByNumber",
  "eth_feeHistory", "eth_gasPrice", "eth_maxPriorityFeePerGas", "eth_estimateGas",
  "eth_call", "eth_simulateV1",
]);
const primary = new URL(ETHEREUM_PRIMARY_RPC);
const backup = new URL(ETHEREUM_BACKUP_RPC);
const cooldown = new Map<string, { until: number; reason: "unavailable" | "rateLimit" | "timeout" }>();
type Reply = Awaited<ReturnType<typeof fetchTextBounded>>;

function retryDelay(response: Response) {
  const value = response.headers.get("retry-after");
  const delay = value && (/^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now());
  return Math.min(300_000, Math.max(1000, delay || 4000 + Math.random() * 1000));
}

function failure({ response, text }: Reply) {
  if (response.status === 429) return "rateLimit";
  // Providers sometimes return an actual EVM rejection with HTTP 500.
  // Never treat a structured execution error as a transport failure.
  if (!response.ok || text.includes('"error"')) {
    try {
      const error = JSON.parse(text)?.error;
      if (error?.code === -32005) return "rateLimit";
      if (error?.code === -32601 || error?.code === -32004) return "unsupported";
      if (error && typeof error.code === "number") return null;
    } catch { /* A gateway may respond with plain text. */ }
  }
  if (response.status === 408) return "timeout";
  return response.status >= 500 ? "unavailable" : null;
}

async function canUseBackup(read: WalletRead) {
  try {
    const entry = (await getStoredNetworksInfo()).Ethereum;
    return entry.rpcUrl === ETHEREUM_PRIMARY_RPC && !entry.rpcOnly &&
      !(read.priority === "portfolio" && entry.hidden);
  } catch { return false; }
}

function available(url: URL) {
  return (cooldown.get(url.href)?.until ?? 0) <= Date.now();
}

// Only internal, explicitly scoped reads can leave the selected endpoint.
// Never forward custom headers, dapp RPC, trace requests, nonces or writes.
export async function scheduledRpcFetch(
  endpoint: URL, init: RequestInit, timeoutMs: number, maxBytes: number, read?: WalletRead,
): Promise<Reply> {
  let method = "";
  if (typeof init.body === "string") {
    try { method = JSON.parse(init.body)?.method ?? ""; } catch { /* viem owns serialization */ }
  }
  const priority = rpcPriority(method, read?.priority);
  const deadline = Date.now() + timeoutMs;
  if (read?.chainId !== 1 || endpoint.href !== primary.href || !allowed.has(method)) {
    return rpcScheduler.run(endpoint, priority, timeoutMs, remaining =>
      fetchTextBounded(endpoint, init, { timeoutMs: remaining, maxBytes }), init.signal);
  }

  const attempt = (url: URL, limit: number) => rpcScheduler.run(url, priority, limit, async remaining => {
    if (!available(url)) throw new RpcEndpointError(cooldown.get(url.href)!.reason);
    // Recheck after waiting in the queue, including on a cached viem client.
    if (url === backup && !(await canUseBackup(read))) throw new RpcEndpointError("unavailable");
    const options: RequestInit = url === backup ? {
      method: "POST", body: init.body, signal: init.signal,
      headers: { "Content-Type": "application/json" },
      credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
    } : init;
    const budget = Math.min(remaining, deadline - Date.now());
    if (budget <= 0) throw new HttpRequestTimeoutError();
    let reply: Reply;
    try {
      reply = await fetchTextBounded(url, options, { timeoutMs: budget, maxBytes });
    } catch (error) {
      if (!init.signal?.aborted && (error instanceof TypeError || error instanceof HttpRequestTimeoutError)) {
        cooldown.set(url.href, { until: Date.now() + 2000, reason: error instanceof TypeError ? "unavailable" : "timeout" });
      }
      throw error;
    }
    const reason = failure(reply);
    if (reason === "unsupported") return reply;
    if (reason) {
      cooldown.set(url.href, { until: Date.now() + retryDelay(reply.response), reason });
      throw new RpcEndpointError(reason);
    }
    return reply;
  }, init.signal);

  let unsupported: Reply | undefined;
  try {
    if (!available(primary)) throw new RpcEndpointError(cooldown.get(primary.href)!.reason);
    const result = await attempt(primary, Math.ceil(timeoutMs * 0.65));
    if (method !== "eth_simulateV1" || failure(result) !== "unsupported") return result;
    unsupported = result;
  } catch (error) {
    if (init.signal?.aborted || !available(backup) ||
        !(error instanceof RpcEndpointError || error instanceof HttpRequestTimeoutError || error instanceof TypeError)) throw error;
    if (!(await canUseBackup(read))) throw error;
  }
  if (unsupported && (!available(backup) || !(await canUseBackup(read)))) return unsupported;
  return attempt(backup, deadline - Date.now());
}

const pending = new Map<string, Promise<unknown>>();

// Gas pricing already requests the latest header. A concurrent simulation
// can pin to its height, but never to an older, pending or numbered header.
export function pendingReviewHeader(endpoint: URL, read: WalletRead | undefined, timeout: number) {
  if (read?.priority !== "review") return undefined;
  return pending.get(JSON.stringify([endpoint.href, read, "eth_getBlockByNumber", ["latest", false], timeout]));
}

// Coalesce only identical wallet reads while in flight. No result survives
// settlement, so signing and later reviews cannot inherit a stale balance.
export function shareWalletRead<T>(endpoint: URL, read: WalletRead | undefined, method: string,
  params: unknown, timeout: number, request: () => Promise<T>): Promise<T> {
  if (!read || !allowed.has(method)) return request();
  let key: string;
  try { key = JSON.stringify([endpoint.href, read, method, params, timeout]); }
  catch { return request(); }
  if (key.length > 128_000) return request();
  const existing = pending.get(key);
  if (existing) return existing as Promise<T>;
  const result = request().finally(() => pending.delete(key));
  pending.set(key, result);
  return result;
}
