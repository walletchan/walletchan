import { matchCalldataFormat } from "@/lib/clearSigning/matchDescriptor";
import type { Erc7730Descriptor } from "@/lib/clearSigning/types";
import type { DescriptorLookup } from "./types";

export const MAX_REGISTRY_BYTES = 8 * 1024 * 1024;
export interface Registry {
  schema: 1;
  generatedAt: number;
  revision: string;
  entries: Record<string, number[]>;
  descriptors: Erc7730Descriptor[];
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// The renderer iterates nested groups and calls string methods on field metadata.
function validField(field: unknown, depth = 0): boolean {
  if (!record(field) || depth > 32) return false;
  for (const key of ["path", "format", "label", "$ref", "separator"]) {
    if (field[key] !== undefined && typeof field[key] !== "string") return false;
  }
  return field.fields === undefined || (Array.isArray(field.fields) &&
    field.fields.every(child => validField(child, depth + 1)));
}

function validFormat(format: unknown): boolean {
  if (!record(format)) return false;
  for (const paths of [format.required, format.excluded]) {
    if (paths !== undefined && (!Array.isArray(paths) ||
        !paths.every(path => typeof path === "string"))) return false;
  }
  return format.fields === undefined ||
    (Array.isArray(format.fields) && format.fields.every(field => validField(field)));
}

export async function parseRegistry(text: string, now: number): Promise<Registry> {
  const encoder = new TextEncoder();
  if (typeof text !== "string" || text.length > MAX_REGISTRY_BYTES ||
      encoder.encode(text).length > MAX_REGISTRY_BYTES) throw new Error("Invalid snapshot size");
  const data = JSON.parse(text);
  if (data?.schema !== 1 || !Number.isSafeInteger(data.generatedAt) ||
      data.generatedAt <= 0 || data.generatedAt > now + 300_000 ||
      !record(data.entries) || !Array.isArray(data.descriptors) || !data.descriptors.length ||
      typeof data.revision !== "string" || !/^[a-f0-9]{64}$/.test(data.revision)) {
    throw new Error("Invalid registry header");
  }
  const { entries, descriptors } = data as Registry;
  if (!Object.keys(entries).length) throw new Error("Empty registry");
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(JSON.stringify({ entries, descriptors })));
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== data.revision) throw new Error("Registry checksum mismatch");

  // Check deployment membership even for implementation lookups, before extending a proxy.
  const bindings = descriptors.map(descriptor => {
    const formats = descriptor?.display?.formats;
    const definitions = descriptor?.display?.definitions;
    if (!record(formats) || !Object.keys(formats).length ||
        !Object.values(formats).every(validFormat) ||
        (definitions !== undefined && (!record(definitions) ||
          !Object.values(definitions).every(field => validField(field)))) ||
        encoder.encode(JSON.stringify(descriptor)).length > 512 * 1024) {
      throw new Error("Invalid registry descriptor");
    }
    const keys = new Set<string>();
    for (const kind of ["calldata", "eip712"] as const) {
      const context = descriptor.context?.[kind === "calldata" ? "contract" : "eip712"];
      for (const { chainId, address } of context?.deployments ?? []) {
        if (!Number.isSafeInteger(chainId) || chainId <= 0 || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
          throw new Error("Invalid deployment");
        }
        keys.add(`${chainId}:${address.toLowerCase()}:${kind}`);
      }
    }
    return keys;
  });
  for (const [key, ids] of Object.entries(entries)) {
    if (!Array.isArray(ids) || !ids.length ||
        ids.some(id => !Number.isSafeInteger(id) || !bindings[id]?.has(key))) {
      throw new Error("Invalid registry binding");
    }
  }
  return data;
}

export function lookupDescriptor(registry: Registry, lookup: DescriptorLookup) {
  const { chainId, address, kind, selector, formatKey } = lookup;
  const ids = registry.entries[`${chainId}:${address.toLowerCase()}:${kind}`] ?? [];
  for (const id of ids) {
    const descriptor = registry.descriptors[id];
    if (kind === "calldata") {
      if (!selector || matchCalldataFormat(descriptor, selector)) return descriptor;
    } else if (!formatKey || Object.keys(descriptor.display?.formats ?? {}).some(
      key => key.replace(/\s+/g, "") === formatKey.replace(/\s+/g, ""),
    )) return descriptor;
  }
  return null;
}
