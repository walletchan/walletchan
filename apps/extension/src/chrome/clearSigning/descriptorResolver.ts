import { resolveProxyImplementation } from "../network/proxyResolver";
import { registryStore } from "./descriptorClient";
import { extendDescriptorDeployments } from "./deploymentExtension";
import type { DescriptorLookup } from "./types";
import type { Erc7730Descriptor } from "@/lib/clearSigning/types";

export interface DescriptorResolutionDependencies {
  fetchDescriptor: (
    lookup: DescriptorLookup,
  ) => Promise<Erc7730Descriptor | null>;
  resolveProxy: (
    chainId: number,
    address: string,
  ) => Promise<{ implementation: string; kind: string } | null>;
}

const DEFAULT_DEPENDENCIES: DescriptorResolutionDependencies = {
  fetchDescriptor: lookup => registryStore.lookup(lookup),
  resolveProxy: resolveProxyImplementation,
};

/** Local direct lookup followed by configured-RPC proxy fallback. */
export async function resolveLocalDescriptor(
  lookup: DescriptorLookup,
  dependencies: DescriptorResolutionDependencies = DEFAULT_DEPENDENCIES,
): Promise<Erc7730Descriptor | null> {
  const direct = await dependencies.fetchDescriptor(lookup);
  if (direct) return direct;
  try {
    const proxy = await dependencies.resolveProxy(lookup.chainId, lookup.address);
    if (!proxy) return null;
    const descriptor = await dependencies.fetchDescriptor({
      ...lookup, address: proxy.implementation,
    });
    return descriptor
      ? extendDescriptorDeployments(descriptor, lookup.kind, lookup.chainId, lookup.address)
      : null;
  } catch {
    return null;
  }
}
