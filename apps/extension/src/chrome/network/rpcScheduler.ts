import { ETHEREUM_BACKUP_RPC, ETHEREUM_PRIMARY_RPC } from "@/constants/externalUrls";
import { HttpRequestTimeoutError } from "./boundedHttp";

export type RpcPriority = "critical" | "review" | "normal" | "portfolio";
const rank = { critical: 0, review: 1, normal: 2, portfolio: 3 };
const MAX_CONCURRENT_RPC_REQUESTS = 24;
const PUBLIC_HOSTS = new Set([new URL(ETHEREUM_PRIMARY_RPC).origin, new URL(ETHEREUM_BACKUP_RPC).origin]);

type Job = {
  origin: string;
  priority: RpcPriority;
  deadline: number;
  start: () => void;
  cancel: () => void;
};

export function rpcPriority(method: string, priority?: RpcPriority): RpcPriority {
  if (/^(eth_sendRawTransaction|eth_sendTransaction|eth_getTransactionCount)$/.test(method)) return "critical";
  return priority ?? (method === "eth_estimateGas" ? "review" : "normal");
}

// One scheduler per extension context. Only origins are retained for pacing.
export class RpcScheduler {
  private queue: Job[] = [];
  private running = 0;
  private active = new Map<string, number>();
  private starts = new Map<string, number[]>();
  private timer?: ReturnType<typeof setTimeout>;

  run<T>(url: URL, priority: RpcPriority, timeout: number, task: (remaining: number) => Promise<T>, signal?: AbortSignal | null): Promise<T> {
    const origin = url.origin;
    const deadline = Date.now() + timeout;
    return new Promise<T>((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      if (this.queue.length >= (rank[priority] < 2 ? 256 : 224)) {
        return reject(new Error("RPC queue full. Retry shortly."));
      }
      const remove = () => signal?.removeEventListener("abort", abort);
      const abort = () => {
        this.queue = this.queue.filter(item => item !== job);
        job.cancel();
        this.drain();
      };
      const job: Job = {
        origin, priority, deadline,
        cancel: () => { remove(); reject(signal?.reason ?? new HttpRequestTimeoutError()); },
        start: () => {
          remove();
          this.running++;
          this.active.set(origin, (this.active.get(origin) ?? 0) + 1);
          const finish = () => {
            this.running--;
            const left = this.active.get(origin)! - 1;
            if (left) this.active.set(origin, left);
            else this.active.delete(origin);
            this.drain();
          };
          void (async () => {
            try {
              const remaining = deadline - Date.now();
              if (remaining <= 0) throw new HttpRequestTimeoutError();
              resolve(await task(remaining));
            }
            catch (error) { reject(error); }
            finally { finish(); }
          })();
        },
      };
      signal?.addEventListener("abort", abort, { once: true });
      this.queue.push(job);
      this.queue.sort((a, b) => rank[a.priority] - rank[b.priority]);
      this.drain();
    });
  }

  private drain() {
    clearTimeout(this.timer);
    const now = Date.now();
    let next = Infinity;
    for (let i = 0; i < this.queue.length;) {
      const job = this.queue[i];
      const { origin, deadline, priority } = job;
      if (deadline <= now) {
        this.queue.splice(i, 1);
        job.cancel();
        continue;
      }
      // Leave two global slots and public request starts for review and submission.
      const reserved = rank[priority] >= 2 ? 2 : 0;
      const paced = PUBLIC_HOSTS.has(origin);
      const recent = (this.starts.get(origin) ?? []).filter(t => t > now - 1000);
      const budget = priority === "critical" ? 8 : reserved ? 6 : 7;
      if (this.running >= MAX_CONCURRENT_RPC_REQUESTS - reserved ||
          (this.active.get(origin) ?? 0) >= (paced ? 4 : 16) ||
          (paced && recent.length >= budget)) {
        next = Math.min(next, deadline, recent.length ? recent[0] + 1000 : Infinity);
        i++;
        continue;
      }
      if (paced) this.starts.set(origin, [...recent, now]);
      this.queue.splice(i, 1);
      job.start();
    }
    if (Number.isFinite(next)) this.timer = setTimeout(() => this.drain(), Math.max(1, next - now));
  }
}

export const rpcScheduler = new RpcScheduler();
