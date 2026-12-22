import { isAddress, zeroAddress } from "viem";

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function uint(value: unknown) {
  if (typeof value !== "string" || !/^(?:0x[\da-f]{1,64}|\d{1,78})$/i.test(value)) return;
  const n = BigInt(value);
  if (n < 1n << 256n) return n.toString();
}

function label(value: unknown) {
  if (typeof value !== "string") return;
  return (
    value
      .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "")
      .trim()
      .slice(0, 128) || undefined
  );
}

// Only use cached previews. Original metadata can point to arbitrary tracking
// URLs or carry large inline documents. Never fetch those in the API.
function preview(...values: unknown[]) {
  for (const value of values) {
    if (typeof value !== "string" || value.length > 1024) continue;
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
        continue;
      if (
        url.origin === "https://nft2-cdn.alchemy.com" ||
        (url.origin === "https://res.cloudinary.com" &&
          url.pathname.startsWith("/alchemyapi/image/upload/"))
      ) {
        return url.href;
      }
    } catch {
      /* Try the next cached size. */
    }
  }
}

function holding(
  chainId: number | undefined,
  address: unknown,
  id: unknown,
  type: unknown,
  amount: unknown,
) {
  const standard = type === "ERC721" ? "erc721" : type === "ERC1155" ? "erc1155" : undefined;
  const tokenId = uint(id);
  const balance = uint(amount);
  if (
    !chainId ||
    !standard ||
    !tokenId ||
    !balance ||
    balance === "0" ||
    (standard === "erc721" && balance !== "1") ||
    typeof address !== "string" ||
    !isAddress(address, { strict: false }) ||
    address === zeroAddress
  )
    return;
  return { chainId, tokenAddress: address.toLowerCase(), tokenId, standard, balance };
}

export function zerionItem(value: unknown, chains: Map<string, number>) {
  const row = record(value);
  const chain = record(record(record(row.relationships).chain).data).id;
  const attrs = record(row.attributes);
  const nft = record(attrs.nft_info);
  const content = record(nft.content);
  const item = holding(
    typeof chain === "string" ? chains.get(chain) : undefined,
    nft.contract_address,
    nft.token_id,
    nft.interface,
    attrs.amount,
  );
  if (!item) return;
  return {
    ...item,
    name: label(nft.name),
    collectionName: label(record(attrs.collection_info).name),
    imageUrl: preview(record(content.preview).url, record(content.detail).url),
    spam: record(nft.flags).is_spam === true,
  };
}

export function alchemyItem(value: unknown, networks: Map<string, number>, owner: string) {
  const nft = record(value);
  if (typeof nft.address !== "string" || nft.address.toLowerCase() !== owner) return;
  const contract = record(nft.contract);
  const image = record(nft.image);
  const item = holding(
    typeof nft.network === "string" ? networks.get(nft.network) : undefined,
    contract.address,
    nft.tokenId,
    nft.tokenType,
    nft.balance,
  );
  if (!item) return;
  return {
    ...item,
    name: label(nft.name),
    collectionName: label(record(nft.collection).name) ?? label(contract.name),
    imageUrl: preview(image.thumbnailUrl, image.pngUrl, image.cachedUrl),
    spam: contract.isSpam === true,
  };
}
