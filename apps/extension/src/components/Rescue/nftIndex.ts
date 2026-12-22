import { getAddress, isAddress, zeroAddress, type Address } from "viem";
import { WALLETCHAN_NFT_API } from "@/constants/externalUrls";
import { fetchJsonBounded } from "@/chrome/network/boundedHttp";
import { assetId } from "@/chrome/rescue/policy";
import { isAllowedRemoteImageUrl } from "@/lib/remoteImagePolicy";

export type NftIndex = {
  owner: Address;
  cursors: string[];
  nextCursor?: string;
  incomplete: boolean;
  rows: IndexedNft[];
};
export type IndexedNft = {
  chainId: number;
  token: Address;
  id: string;
  kind: "erc721" | "erc1155";
  collection?: string;
  nftName?: string;
  imageUrl?: string;
  spam?: boolean;
  quantity: string;
};

const MAX_PAGES = 20;
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const isUint256 = (v: unknown): v is string =>
  typeof v === "string" && /^(0|[1-9]\d{0,77})$/.test(v) && BigInt(v) < 1n << 256n;

function label(value: unknown) {
  if (typeof value !== "string" || value.length > 128 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value))
    return;
  return value.trim() || undefined;
}

// Only provider-hosted previews go to SafeImage. The worker independently
// verifies the token and full balance at review, regardless of this metadata.
function preview(value: unknown) {
  if (typeof value !== "string" || !isAllowedRemoteImageUrl(value)) return;
  const url = new URL(value);
  if (url.search || url.hash) return;
  if (url.hostname === "nft2-cdn.alchemy.com" ||
    (url.hostname === "res.cloudinary.com" && url.pathname.startsWith("/alchemyapi/image/upload/"))) return url.href;
}

function parseItem(item: unknown): IndexedNft | undefined {
  if (!record(item)) return;
  const { chainId, standard: kind, tokenAddress: token, tokenId: id, balance: quantity } = item;
  if (typeof chainId !== "number" || !Number.isSafeInteger(chainId) || chainId <= 0) return;
  if (kind !== "erc721" && kind !== "erc1155") return;
  if (typeof token !== "string" || !isAddress(token) || token === zeroAddress) return;
  if (!isUint256(id) || !isUint256(quantity) || quantity === "0" || (kind === "erc721" && quantity !== "1")) return;
  return {
    chainId, kind, token: getAddress(token), id, quantity,
    collection: label(item.collectionName),
    nftName: label(item.name),
    imageUrl: preview(item.imageUrl),
    spam: item.spam === true,
  };
}

export async function loadNftPage(
  owner: Address,
  previous: NftIndex | undefined,
  signal: AbortSignal,
): Promise<NftIndex> {
  if (!isAddress(owner) || owner === zeroAddress || (previous && previous.owner !== owner))
    throw new Error("Invalid NFT owner");
  signal.throwIfAborted();
  if (previous && !previous.nextCursor) return previous;
  const url = new URL(WALLETCHAN_NFT_API);
  url.searchParams.set("address", owner.toLowerCase());
  if (previous?.nextCursor) url.searchParams.set("cursor", previous.nextCursor);
  const { response, data } = await fetchJsonBounded(url, { signal, cache: "no-store" }, {
    timeoutMs: 15000, maxBytes: 256 * 1024,
  });
  signal.throwIfAborted();
  if (!response.ok || !record(data) || data.address !== owner.toLowerCase() ||
      (data.source !== "zerion" && data.source !== "alchemy") ||
      (previous?.nextCursor && !previous.nextCursor.startsWith(data.source + ":")) ||
      !Array.isArray(data.items) || data.items.length > 50)
    throw new Error("Invalid NFT holdings page");

  const key = (row: IndexedNft) => row.chainId + ":" + assetId(row);
  const rows = new Map((previous?.rows ?? []).map((row) => [key(row), row]));
  const incomplete = !!previous?.incomplete || data.incomplete === true;
  for (const item of data.items) {
    const row = parseItem(item);
    if (row) rows.set(key(row), row);
  }
  const cursors = previous?.cursors ?? [];
  const next = data.nextCursor;
  const valid = typeof next === "string" && /^(zerion|alchemy):[\w+/=-]{1,1024}$/.test(next) &&
    next.startsWith(data.source + ":") && !cursors.includes(next) && cursors.length + 1 < MAX_PAGES;
  return {
    owner, rows: [...rows.values()],
    incomplete: incomplete || (next != null && !valid),
    nextCursor: valid ? next : undefined,
    cursors: valid ? [...cursors, next] : cursors,
  };
}
