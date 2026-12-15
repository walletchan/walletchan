import { gunzipSync } from "node:zlib";
import { unstable_cache } from "next/cache";
import { buildClearSigningBundle, compressClearSigningBundle } from "@/lib/clearSigningBundle";
import {
  fetchRegistryBytes, REGISTRY_ARCHIVE_URL, REGISTRY_MAX_ARCHIVE_BYTES,
  REGISTRY_REVALIDATE_SECONDS,
} from "@/lib/clearSigningRegistry";

export const runtime = "nodejs";

const readSnapshot = unstable_cache(async () => {
  const archive = await fetchRegistryBytes(REGISTRY_ARCHIVE_URL, REGISTRY_MAX_ARCHIVE_BYTES);
  return compressClearSigningBundle(await buildClearSigningBundle(archive));
}, ["clear-signing-bundle-v1"], { revalidate: REGISTRY_REVALIDATE_SECONDS });

export async function GET(request: Request) {
  try {
    const { compressed, etag } = await readSnapshot();
    const headers = {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=0, must-revalidate",
      ETag: etag,
    };
    if (request.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(gunzipSync(Buffer.from(compressed, "base64")).toString("utf8"), { headers });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
