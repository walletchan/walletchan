// Shared ENS browsing types ported from dapp3's src/lib/messaging.ts.

export type ResolveKind = "ipfs" | "ipns" | "web3";

// Tagged error codes the SW routes on. Plain string errors stay as-is for the
// generic error page; `code` is set only when the SW needs to take a specific
// branch (e.g. bouncing to the Kubo setup screen instead of the error page).
export type ResolveErrorCode = "kubo-cors-blocked" | "no-mainnet-rpc";

export type ResolveResponse =
  | {
      ok: true;
      kind: ResolveKind;
      value: string;
      ensName: string;
      directHtml?: string;
      contentChainId?: number;
      // `true` when the resolution bypassed verified-state checks. Always true
      // in this iteration (Helios is deferred); the field is kept so the
      // banner / error surfaces can warn the user once Helios lands.
      trustedDirectly: boolean;
      contractAddress?: `0x${string}`;
    }
  | {
      ok: false;
      error: string;
      code?: ResolveErrorCode;
    };

export type TabContext = {
  ensName: string;
  kind: ResolveKind;
  value: string;
  path: string;
  trustedDirectly: boolean;
  contractAddress?: `0x${string}`;
  fromCache?: boolean;
};
