import { PortfolioRequestError, type PortfolioResponse } from "@/chrome/portfolio/api";
import { BUNDLE_TTL } from "@/chrome/portfolio/bundleCache";
import { getDefiTotal, getWalletTokenTotal } from "@/components/tokenHoldingsUtils";
import { hasRenderablePortfolioToken } from "../Holdings/transforms";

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

const REQUEST_GAP = 2_000;
const MAX_JITTER = 500;
const RATE_LIMIT_GAP = 30_000;

export type RefreshAttempt = { force: boolean | readonly string[] };

export interface Progress {
  data: Map<string, PortfolioResponse>;
  subtotal: number;
  failed: string[];
  pending: number;
  fetchedAt?: number;
  refreshed?: boolean;
}

export function bundleBalance(progress: Progress, total: number, lastComplete?: number) {
  if (progress.pending) return lastComplete ?? 0;
  if (progress.failed.length) return lastComplete ?? total;
  return total;
}

function memberTotal(portfolio: PortfolioResponse) {
  return getWalletTokenTotal(portfolio.tokens.filter(hasRenderablePortfolioToken)) +
    getDefiTotal(portfolio.defiPositions) + (portfolio.omittedTokenValueUsd ?? 0);
}

export function rankMembers(addresses: string[], data: ReadonlyMap<string, PortfolioResponse>) {
  return addresses.map(address => {
    const portfolio = data.get(address);
    return { address, value: portfolio ? memberTotal(portfolio) : 0 };
  }).sort((a, b) => b.value - a.value).map(member => member.address);
}

/** One serial queue per selected bundle. Reuse successful members on switch or retry. */
export async function refreshMembers(
  addresses: string[],
  cached: Map<string, PortfolioResponse>,
  session: BundleSession,
  signal: AbortSignal,
  fetchOne: (address: string) => Promise<PortfolioResponse>,
  publish: (progress: Progress) => void,
  spacing?: number,
  force: RefreshAttempt["force"] = false,
  refreshOrder?: readonly string[],
) {
  const { recent } = session;
  const data = new Map(cached);
  const failed: string[] = [];
  const timestamps = new Map<string, number>();
  // The holdings list can show stale rows. Only count members ready for this pass.
  let subtotal = 0;
  const missing = addresses.filter((address) => {
    const hit = recent.get(address);
    if (!hit) return true;
    data.set(address, hit.data);
    timestamps.set(address, hit.timestamp);
    const age = Date.now() - hit.timestamp;
    const requested = typeof force === "boolean" ? force : force.includes(address);
    if (requested || age < 0 || age >= BUNDLE_TTL) return true;
    subtotal += memberTotal(hit.data);
    return false;
  });
  // The ranking is only a hint. Always fetch each pending member exactly once.
  const remaining = new Set(missing);
  const queue = refreshOrder?.filter(address => remaining.delete(address)) ?? [];
  queue.push(...rankMembers([...remaining], data));
  let pending = queue.length;
  let refreshed = false;
  const emit = () => publish({
    data: new Map(data), failed: [...failed], pending, refreshed, subtotal,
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
    let gap = spacing ?? REQUEST_GAP + Math.floor(Math.random() * (MAX_JITTER + 1));
    session.nextRequestAt = Date.now() + gap;
    try {
      const result = await fetchOne(address);
      if (signal.aborted) return;
      subtotal += memberTotal(result);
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
