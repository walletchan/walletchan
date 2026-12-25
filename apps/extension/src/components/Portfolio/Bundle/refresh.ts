import { PortfolioRequestError, type PortfolioResponse } from "@/chrome/portfolio/api";
import { BUNDLE_TTL } from "@/chrome/portfolio/bundleCache";

// Shared by successive selections and retries in the same bundle tab.
export function createBundleSession() {
  return {
    recent: new Map<string, { data: PortfolioResponse; timestamp: number }>(),
    nextRequestAt: 0,
  };
}
export type BundleSession = ReturnType<typeof createBundleSession>;

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    }
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
  });
}

const REQUEST_GAP = 3_000;
const FALLBACK_GAP = 8_000;
const RATE_LIMIT_GAP = 30_000;

export type RefreshAttempt = { force: boolean | readonly string[] };

export interface Progress {
  data: Map<string, PortfolioResponse>;
  failed: string[];
  pending: number;
  fetchedAt?: number;
  refreshed?: boolean;
}

/** One serial queue per selected bundle. Reuse successful members on switch or retry. */
export async function refreshMembers(
  addresses: string[],
  cached: Map<string, PortfolioResponse>,
  session: BundleSession,
  signal: AbortSignal,
  fetchOne: (address: string) => Promise<PortfolioResponse>,
  publish: (progress: Progress) => void,
  spacing = REQUEST_GAP,
  force: RefreshAttempt["force"] = false,
) {
  const { recent } = session;
  const data = new Map(cached);
  const failed: string[] = [];
  const timestamps = new Map<string, number>();
  const queue = addresses.filter((address) => {
    const hit = recent.get(address);
    if (!hit) return true;
    data.set(address, hit.data);
    timestamps.set(address, hit.timestamp);
    const age = Date.now() - hit.timestamp;
    const requested = typeof force === "boolean" ? force : force.includes(address);
    return requested || age < 0 || age >= BUNDLE_TTL;
  });
  let pending = queue.length;
  let refreshed = false;
  const emit = () => publish({
    data: new Map(data), failed: [...failed], pending, refreshed,
    fetchedAt: timestamps.size === addresses.length ? Math.min(...timestamps.values()) : undefined,
  });
  if (signal.aborted) return;
  emit();
  for (const address of queue) {
    if (signal.aborted) return;
    const wait = session.nextRequestAt - Date.now();
    if (wait > 0) await pause(wait, signal);
    if (signal.aborted) return;
    // Even a cancelled request may already have reached the server.
    session.nextRequestAt = Date.now() + spacing;
    let gap = spacing;
    try {
      const result = await fetchOne(address);
      if (signal.aborted) return;
      // The API can return HTTP 200 via Alchemy when Zerion is throttled.
      if (result.source === "alchemy") gap = FALLBACK_GAP;
      data.set(address, result);
      recent.delete(address);
      const timestamp = Date.now();
      timestamps.set(address, timestamp);
      refreshed = true;
      recent.set(address, { data: result, timestamp });
      while (recent.size > 32) recent.delete(recent.keys().next().value!);
    } catch (error) {
      if (signal.aborted) return;
      failed.push(address);
      if (error instanceof PortfolioRequestError && error.status === 429) {
        gap = RATE_LIMIT_GAP;
        failed.push(...queue.slice(queue.length - pending + 1));
        pending = 1;
      }
    }
    session.nextRequestAt = Date.now() + gap;
    pending--;
    emit();
    if (!pending) break;
  }
}
