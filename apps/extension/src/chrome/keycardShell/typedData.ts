import { getTypesForEIP712Domain, hashTypedData, toHex } from "viem";

// Keep the reviewed digest independent of Shell's JSON representation.
export function shellTypedData(input: Record<string, unknown>) {
  const domain = { ...input.domain as Record<string, unknown> };
  if (domain.chainId !== undefined) {
    const chain = Number(domain.chainId);
    if (!Number.isSafeInteger(chain) || chain <= 0) throw new Error("Invalid typed data chain ID.");
    domain.chainId = chain;
  }
  const types = { EIP712Domain: getTypesForEIP712Domain({ domain: domain as never }), ...input.types as object };
  const json = JSON.stringify({ types, primaryType: input.primaryType, domain, message: input.message },
    (_, value) => typeof value === "bigint" ? value.toString() : value);
  const hash = hashTypedData(input as never);
  if (hashTypedData(JSON.parse(json)) !== hash) throw new Error("Keycard Shell typed data differs from review.");
  return { hash, data: toHex(json) };
}
