import type { DescriptorKind } from "@/lib/clearSigning/types";
import { resolveLocalDescriptor } from "./descriptorResolver";
import { getClearSigningEnabled } from "./settings";
import type {
  DescriptorLookup,
  GetDescriptorMessage,
  GetDescriptorResponse,
} from "./types";

export interface ClearSigningHandlerDependencies {
  getEnabled: () => Promise<boolean>;
  resolveDescriptor: (
    lookup: DescriptorLookup,
  ) => Promise<GetDescriptorResponse["descriptor"]>;
}

const DEFAULT_DEPENDENCIES: ClearSigningHandlerDependencies = {
  getEnabled: getClearSigningEnabled,
  resolveDescriptor: resolveLocalDescriptor,
};

function normalizeLookup(
  message: GetDescriptorMessage,
): DescriptorLookup | null {
  const chainId = Number(message.chainId);
  const address = String(message.address || "").toLowerCase();
  const kind = message.kind as DescriptorKind;
  const selector =
    typeof message.selector === "string" &&
    /^0x[0-9a-fA-F]{8}$/.test(message.selector)
      ? message.selector.toLowerCase()
      : undefined;
  const formatKey =
    typeof message.formatKey === "string" && message.formatKey.length <= 8192
      ? message.formatKey
      : undefined;
  if (!chainId || !/^0x[0-9a-f]{40}$/.test(address)) return null;
  if (kind !== "calldata" && kind !== "eip712") return null;
  return { chainId, address, kind, selector, formatKey };
}

export async function handleGetClearSigningDescriptorWithDependencies(
  message: GetDescriptorMessage,
  dependencies: ClearSigningHandlerDependencies,
): Promise<GetDescriptorResponse> {
  const enabled = await dependencies.getEnabled();
  if (!enabled) return { descriptor: null, enabled: false };

  const lookup = normalizeLookup(message);
  if (!lookup) return { descriptor: null, enabled };
  const descriptor = await dependencies.resolveDescriptor(lookup);
  return { descriptor, enabled };
}

export async function handleGetClearSigningDescriptor(
  message: GetDescriptorMessage,
): Promise<GetDescriptorResponse> {
  return handleGetClearSigningDescriptorWithDependencies(
    message,
    DEFAULT_DEPENDENCIES,
  );
}
