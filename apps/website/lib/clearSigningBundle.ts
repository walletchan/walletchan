import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { applyDaiExpiryOverride } from "../app/api/clearsigning/descriptor/daiExpiryOverride";
import {
  compileRegistry, readRegistryArchive, REGISTRY_MAX_DESCRIPTOR_BYTES,
  type RegistryDescriptor,
} from "./clearSigningRegistry";

// One archive pins includes, deployments and formats to the same upstream revision.
export async function buildClearSigningBundle(archive: Buffer) {
  const { index, resolved } = compileRegistry(await readRegistryArchive(archive));
  const descriptors: RegistryDescriptor[] = [];
  const ids = new Map<RegistryDescriptor, number>();
  const entries: Record<string, number[]> = {};
  for (const [chain, addresses] of Object.entries(index.entries)) {
    for (const [address, kinds] of Object.entries(addresses)) {
      for (const kind of ["calldata", "eip712"] as const) {
        const paths = kinds[kind];
        if (!paths) continue;
        entries[`${chain}:${address}:${kind}`] = (Array.isArray(paths) ? paths : [paths]).map(path => {
          const original = resolved.get(path);
          if (!original) throw new Error("Missing resolved descriptor");
          const descriptor = applyDaiExpiryOverride(original, chain, address, kind);
          let id = ids.get(descriptor);
          if (id === undefined) {
            if (Buffer.byteLength(JSON.stringify(descriptor)) > REGISTRY_MAX_DESCRIPTOR_BYTES) {
              throw new Error("Expanded descriptor too large");
            }
            id = descriptors.push(descriptor) - 1;
            ids.set(descriptor, id);
          }
          return id;
        });
      }
    }
  }
  const revision = createHash("sha256").update(JSON.stringify({ entries, descriptors })).digest("hex");
  const text = JSON.stringify({ schema: 1, generatedAt: Date.now(), revision, entries, descriptors });
  if (Buffer.byteLength(text) > 8 * 1024 * 1024) throw new Error("Snapshot too large");
  return text;
}

export function compressClearSigningBundle(text: string) {
  // Keep the Next Data Cache entry small. HTTP compression is handled by the host.
  const compressed = gzipSync(text).toString("base64");
  if (compressed.length > 1024 * 1024) throw new Error("Snapshot exceeds cache budget");
  return { compressed, etag: `"${JSON.parse(text).revision}"` };
}
