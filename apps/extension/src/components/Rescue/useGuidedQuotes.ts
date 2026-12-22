import { useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { getChainConfig } from "@/constants/chainRegistry";
import type { GasChoice } from "@/chrome/rescue/guidedGas";
import type { Review, Selection } from "@/chrome/rescue/policy";
import type { RescueRelay } from "@/chrome/rescue/capabilities";
import type { SponsorSelection } from "@/chrome/rescue/sponsoredTypes";
import type { PickedAsset } from "./inventoryScan";
import { request } from "./rescueRequests";
import { lowFeeMessage, payerFundsMessage } from "@/chrome/rescue/errors";
import { configuredRescueRelay } from "@/chrome/rescue/capabilities";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";

export type NetworkQuote = {
  chainId: number;
  relay: RescueRelay;
  rpcUrl?: string;
  fees?: GasChoice;
  editing?: boolean;
  idle?: boolean;
  review?: Review;
  error?: string;
};

export type QuoteUpdate = boolean | "rpc" | { review: Review; fees: GasChoice };

type Input = (SponsorSelection & { chainId: number }) | {
  sourceId: string;
  payerId: string;
  recipient: Address;
  remember: boolean;
  chosen: PickedAsset[];
  checkNetwork: (id: number) => Promise<void>;
};

// Match the worker's signing margin, including after a suspended tab wakes up.
export const expiring = (review: Review) => review.expires * 1000 <= Date.now() + 12_000;

export function useGuidedQuotes() {
  const { networksInfo } = useNetworks();
  function routeFor(chainId: number) {
    const chain = getResolvedChainById(chainId, networksInfo);
    return { relay: configuredRescueRelay(chainId, chain?.rescueUseRpc), rpcUrl: chain?.rpcUrl };
  }
  const [rows, setRows] = useState<NetworkQuote[]>([]);
  const active = useRef<NetworkQuote[]>([]);
  const pending = useRef(new Map<number, Promise<void>>());
  const [, tick] = useState(0);

  useEffect(() => () => { active.current = []; }, []);
  const reviews = rows.flatMap((row) => row.review ? [row.review] : []);
  const deadline = Math.min(...reviews.map((r) => r.expires)) * 1000 - 12_000;
  useEffect(() => {
    if (!Number.isFinite(deadline) || deadline <= Date.now()) return;
    const timer = window.setTimeout(() => tick((n) => n + 1), deadline - Date.now() + 1);
    return () => window.clearTimeout(timer);
  }, [deadline]);

  function reset() {
    active.current = [];
    setRows([]);
  }

  function removeNetwork(chainId: number) {
    // Keep the other quote objects intact. Late results for the removed
    // network will fail the active-row check when they arrive.
    active.current = active.current.filter((row) => row.chainId !== chainId);
    setRows(active.current);
  }

  function load(input: Input, retry: QuoteUpdate = false) {
    const { sourceId, payerId, remember } = input;
    const sponsored = "target" in input;
    const chains = sponsored ? [input.chainId] : [...new Set(input.chosen.map((asset) => asset.chainId))];
    const existing = active.current;
    const edit = typeof retry === "object" ? retry : undefined;
    if (edit && !existing.some((row) => row.review === edit.review && !row.editing)) return;
    const next = chains.map((chainId): NetworkQuote => {
      const { relay, rpcUrl } = routeFor(chainId);
      // Only retry failed/expired networks from this same selection.
      const previous = existing.find((row) => row.chainId === chainId);
      if (previous && previous.relay === relay && previous.rpcUrl === rpcUrl) {
        if (edit) {
          if (previous.review !== edit.review) return previous;
          return { ...previous, editing: true, error: undefined, fees: edit.fees };
        }
        if (retry === "rpc") return previous;
        if (retry && previous.review && !previous.error && previous.review.payerId === payerId &&
            !expiring(previous.review)) return previous;
      }
      // Private routes require a positive tip. A zero-tip public override
      // cannot be carried over when the user switches to a private relay.
      const fees = previous?.fees;
      const incompatible = relay !== "public" && typeof fees === "object" && fees.maxPriorityFeePerGas === "0";
      return { chainId, relay, rpcUrl, fees: incompatible ? undefined : fees };
    });
    active.current = next;
    setRows(next);
    for (const row of next) {
      if (existing.includes(row)) continue;
      const { chainId, relay } = row;
      const selection: Selection | SponsorSelection = sponsored ? { ...input, relay } : {
        sourceId, payerId, recipient: input.recipient, remember, chainId, relay,
        assets: input.chosen.filter((a) => a.chainId === chainId).map(({ kind, token, id, info }) => ({
          kind, token, id, symbol: info?.symbol, decimals: info?.decimals,
        })),
      };
      // A worker quote supersedes the previous one for this source + network.
      // Serialize only that network and skip superseded payer changes entirely.
      const task = (pending.current.get(chainId) ?? Promise.resolve()).then(async () => {
        if (!active.current.includes(row)) return;
        let result: NetworkQuote;
        try {
          if (!row.editing && !sponsored) await input.checkNetwork(chainId);
          if (!active.current.includes(row)) return;
          const review = await request<Review>(row.editing
            ? { type: "reviewRescue", reviewId: row.review!.id, fees: row.fees }
            : { type: sponsored ? "reviewSponsoredRescue" : "reviewRescue", selection: { ...selection, fees: row.fees } });
          if (review.chainId !== chainId || review.relay !== relay || !review.gasOptions ||
              (sponsored ? !review.callCount : review.recipient !== input.recipient) ||
              review.sourceId !== sourceId || review.payerId !== payerId || !review.id)
            throw Error("Selection changed. Refresh the review.");
          const error = review.insufficientFunds
            ? payerFundsMessage(chainId)
            : review.feeTooLow
              ? lowFeeMessage
              : undefined;
          result = { ...row, editing: false, review, error };
        } catch (error) {
          result = { chainId, relay, rpcUrl: row.rpcUrl, fees: row.fees, error: error instanceof Error ? error.message : "Couldn’t calculate fees." };
        }
        if (!active.current.includes(row)) return;
        active.current = active.current.map((item) => item === row ? result : item);
        setRows(active.current);
      });
      pending.current.set(chainId, task);
    }
  }

  const routeChanged = rows.some((row) => {
    const { relay, rpcUrl } = routeFor(row.chainId);
    return row.relay !== relay || row.rpcUrl !== rpcUrl;
  });
  const loading = routeChanged || rows.some((row) => row.editing || (!row.review && !row.error));
  const networksByError = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.error) continue;
    const networks = networksByError.get(row.error) ?? [];
    networks.push(getChainConfig(row.chainId).name);
    networksByError.set(row.error, networks);
  }
  const error = Array.from(networksByError, ([message, names]) => names.join(", ") + " · " + message).join("\n");
  return { rows, reviews, loading, routeFor, routeChanged, error, expired: reviews.some(expiring), load, reset, removeNetwork };
}
