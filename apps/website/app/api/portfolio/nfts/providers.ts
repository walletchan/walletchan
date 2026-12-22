import { readTextBounded } from "../../../../lib/readTextBounded";
import { PORTFOLIO_CHAINS } from "../chains";
import { fetchZerionChainIds } from "../providers/zerionChains";
import { ZERION_API_BASE } from "../providers/zerionClient";
import { alchemyItem, record, zerionItem } from "./normalize";

const PAGE_SIZE = 50;
// Alchemy rejects the entire request if a token-only network (e.g. MegaETH)
// is included. Only opt in networks verified against the NFT endpoint.
const networks = new Map(
  PORTFOLIO_CHAINS.flatMap(({ chainId, alchemyNetwork }) =>
    alchemyNetwork && [1, 8453, 137, 130, 42161, 10, 56, 43114, 143].includes(chainId)
      ? [[alchemyNetwork, chainId] as const]
      : [],
  ),
);

export const validKey = (key: unknown): key is string =>
  typeof key === "string" && /^[\w+/=-]{1,1024}$/.test(key);

async function requestPage(url: string, init: RequestInit) {
  const response = await fetch(url, { ...init, cache: "no-store", redirect: "error" });
  if (!response.ok) {
    await response.body?.cancel();
    throw Error("NFT lookup failed");
  }
  // Alchemy can include original metadata and full inline images, even
  // when all the client needs is a thumbnail.
  return record(JSON.parse(await readTextBounded(response.body, 8 * 1024 * 1024)));
}

function page<T>(
  rows: unknown,
  normalize: (row: unknown) => T | undefined,
  next: unknown,
  key?: string,
  partial = false,
) {
  if (!Array.isArray(rows) || rows.length > PAGE_SIZE) throw Error("Invalid NFT page");
  // A complete page may contain only unsupported standards. Filtering rows
  // does not mean a network failed or that the next page was lost.
  const items = rows.map(normalize).filter((item) => item !== undefined);
  if (next != null && next !== "" && (!validKey(next) || key === next))
    throw Error("Invalid continuation");
  return { items, incomplete: partial, next: next || undefined };
}

export async function zerion(owner: string, apiKey: string, signal: AbortSignal, key?: string) {
  const url = new URL(`${ZERION_API_BASE}/wallets/${owner}/nft-positions/`);
  url.searchParams.set("page[size]", String(PAGE_SIZE));
  if (key) url.searchParams.set("page[after]", key);
  const [json, chains] = await Promise.all([
    requestPage(url.href, {
      signal,
      headers: { Authorization: "Basic " + Buffer.from(apiKey + ":").toString("base64") },
    }),
    fetchZerionChainIds(apiKey, signal),
  ]);
  if (Array.isArray(json.errors) && json.errors.length) throw Error("Zerion returned errors");
  // Rebuild requests from the original address. Never follow provider URLs.
  const next = record(json.links).next;
  let after: string | undefined;
  if (next != null) {
    if (typeof next !== "string") throw Error("Invalid pagination link");
    const link = new URL(next);
    if (link.origin !== url.origin || link.pathname !== url.pathname)
      throw Error("Unexpected pagination target");
    after = link.searchParams.get("page[after]") || undefined;
    if (!after) throw Error("Missing cursor");
  }
  return page(json.data, (row) => zerionItem(row, chains), after, key);
}

export async function alchemy(owner: string, apiKey: string, signal: AbortSignal, key?: string) {
  const json = await requestPage(
    `https://api.g.alchemy.com/data/v1/${apiKey}/assets/nfts/by-address`,
    {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        addresses: [{ address: owner, networks: [...networks.keys()] }],
        withMetadata: true,
        pageSize: PAGE_SIZE,
        pageKey: key,
      }),
    },
  );
  const data = record(json.data);
  return page(
    data.ownedNfts,
    (row) => alchemyItem(row, networks, owner),
    data.pageKey,
    key,
    !!json.error,
  );
}
