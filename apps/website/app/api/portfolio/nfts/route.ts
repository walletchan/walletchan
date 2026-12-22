import { isAddress, zeroAddress } from "viem";
import { alchemy, validKey, zerion } from "./providers";

function error(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const address = params.get("address")?.toLowerCase();
  if (!address || !isAddress(address) || address === zeroAddress)
    return error("Invalid address", 400);
  const cursor = params.get("cursor");
  const [provider, key, ...extra] = cursor?.split(":") ?? [];
  if (
    cursor !== null &&
    (extra.length || !validKey(key) || (provider !== "zerion" && provider !== "alchemy"))
  ) {
    return error("Invalid cursor", 400);
  }

  // Never splice a different provider's first page into an existing traversal.
  const providers = [
    { source: "zerion", fetch: zerion, apiKey: process.env.ZERION_API_KEY },
    { source: "alchemy", fetch: alchemy, apiKey: process.env.ALCHEMY_API_KEY },
  ];
  let attempted = false;
  for (const candidate of providers) {
    if (!candidate.apiKey || (cursor && candidate.source !== provider)) continue;
    attempted = true;
    try {
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
      const { items, incomplete, next } = await candidate.fetch(
        address,
        candidate.apiKey,
        signal,
        key,
      );
      return Response.json(
        {
          address,
          source: candidate.source,
          items,
          incomplete,
          nextCursor: next ? candidate.source + ":" + next : undefined,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch {
      // Provider URLs can contain API keys. Never log or forward raw errors.
      if (request.signal.aborted) break;
    }
  }
  return error("NFT lookup unavailable", attempted ? 502 : 503);
}
