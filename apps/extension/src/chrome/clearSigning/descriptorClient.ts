import { WALLETCHAN_CLEAR_SIGNING_SNAPSHOT } from "@/constants/externalUrls";
import { fetchTextBounded, readResponseTextBounded } from "../network/boundedHttp";
import { publicSnapshotRepository } from "../storage/publicSnapshotRepository";
import { MAX_REGISTRY_BYTES } from "./registry";
import { RegistryStore, type RegistryRecord } from "./registryStore";
import { getClearSigningEnabled } from "./settings";

const repository = publicSnapshotRepository<"registry", RegistryRecord>("walletchan-clear-signing-v1");

export async function downloadRegistry(etag: string | null) {
  const { response, text } = await fetchTextBounded(
    WALLETCHAN_CLEAR_SIGNING_SNAPSHOT,
    { headers: etag ? { "If-None-Match": etag } : {} },
    { timeoutMs: 15_000, maxBytes: MAX_REGISTRY_BYTES },
  );
  return { status: response.status, text };
}

export const registryStore = new RegistryStore({
  read: () => repository.read("registry"),
  write: record => repository.write("registry", record),
  enabled: getClearSigningEnabled,
  now: Date.now,
  bundled: async () => {
    const response = await fetch(chrome.runtime.getURL("clear-signing.json.gz"), {
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok || !response.body) throw new Error("Packaged registry unavailable");
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    return readResponseTextBounded(new Response(stream), MAX_REGISTRY_BYTES);
  },
  download: downloadRegistry,
});
