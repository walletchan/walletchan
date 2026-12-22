import type { Address, Hex } from "viem";
import type { SwapTxEntry } from "../transactions/swaps/types";
import type { Holding } from "./envelope";
import type { Selection } from "./policy";
import type { PendingTxRequest } from "../requests/pendingTxStorage";
import type { PendingBatchTxRequest } from "../erc5792Types";
import { keccak256, stringToHex } from "viem";

export type RequestTarget = { kind: "transaction" | "batchTransaction"; id: string; fingerprint: Hex };
export type SponsoredTarget = RequestTarget | { kind: "swap"; entries: SwapTxEntry[] };
export type Forward = { recipient: Address; assets: (Holding & { symbol?: string; decimals?: number })[] };
export type SponsorSelection = Omit<Selection, "recipient" | "assets"> & {
  target: SponsoredTarget;
  forward?: Forward;
  functionName?: string;
};
export type Submitted = { hash: Hex; accepted: boolean; txIds: string[] };

// Bind the exact worker-authored request as displayed, including its origin,
// account, edited calldata, chain, and split/transport identifiers.
export function requestTarget(request: PendingTxRequest | PendingBatchTxRequest): RequestTarget {
  return {
    kind: "params" in request ? "batchTransaction" : "transaction",
    id: request.id,
    fingerprint: keccak256(
      stringToHex(
        JSON.stringify(request, (_key, value) =>
          value && typeof value === "object" && !Array.isArray(value)
            ? Object.fromEntries(
                Object.keys(value)
                  .sort()
                  .map((key) => [key, value[key]]),
              )
            : value,
        ),
      ),
    ),
  };
}
