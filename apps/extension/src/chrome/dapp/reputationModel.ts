import type { BrowserDappDirectoryResult } from "../ensBrowsing/dappDirectorySearch";

export type DappConnectionReputation =
  | {
      status: "danger";
      source: "metamask" | "defillama";
      matchedHostname?: string;
    }
  | {
      status: "suspicious";
      source: "metamask";
      matchedHostname?: string;
    }
  | {
      status: "recognized";
      source: "defillama";
      name: string;
    }
  | {
      status: "recognized";
      source: "walletchan";
    }
  | {
      status: "unverified";
      reason: "not-listed" | "check-unavailable";
    };

export interface MetaMaskReputationResult {
  outcome: "blocked" | "suspicious" | "trusted" | "no_match";
  matchType: "blocklist" | "fuzzylist" | "allowlist" | "none";
  matchedHostname?: string;
  snapshot: {
    version: number;
    fetchedAt: string;
    stale: boolean;
  };
}

function normalizedHostname(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 253) {
    return null;
  }
  try {
    const url = new URL(`https://${value}`);
    const hostname = url.hostname.toLowerCase().replace(/\.$/u, "");
    return hostname || null;
  } catch {
    return null;
  }
}

function directoryComparisonHostname(value: string): string | null {
  const hostname = normalizedHostname(value);
  return hostname?.replace(/^www\./u, "") ?? null;
}

export function exactDirectoryMatch(
  hostname: string,
  results: readonly BrowserDappDirectoryResult[],
): BrowserDappDirectoryResult | null {
  const expected = directoryComparisonHostname(hostname);
  if (!expected) return null;
  return results.find(
    (result) => directoryComparisonHostname(result.hostname) === expected,
  ) ?? null;
}

export function combineDappReputation(
  hostname: string,
  metaMask: MetaMaskReputationResult | null,
  directoryResults: readonly BrowserDappDirectoryResult[] | null,
): DappConnectionReputation {
  if (metaMask?.outcome === "blocked") {
    return {
      status: "danger",
      source: "metamask",
      ...(metaMask.matchedHostname
        ? { matchedHostname: metaMask.matchedHostname }
        : {}),
    };
  }
  if (metaMask?.outcome === "suspicious") {
    return {
      status: "suspicious",
      source: "metamask",
      ...(metaMask.matchedHostname
        ? { matchedHostname: metaMask.matchedHostname }
        : {}),
    };
  }
  if (metaMask?.outcome === "trusted") {
    return {
      status: "recognized",
      source: "walletchan",
    };
  }
  const directoryMatch = directoryResults
    ? exactDirectoryMatch(hostname, directoryResults)
    : null;
  if (directoryMatch) {
    return {
      status: "recognized",
      source: "defillama",
      name: directoryMatch.name,
    };
  }
  if (!metaMask || metaMask.snapshot.stale) {
    return { status: "unverified", reason: "check-unavailable" };
  }
  return { status: "unverified", reason: "not-listed" };
}
