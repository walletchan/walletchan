import { parseAbi, zeroAddress, type Address } from "viem";
import { getMainnetNameServiceClient } from "./ensUtils";

export const xnsRegistry = {
  address: "0x6e797ba2d3103aF167918e71a7E01DE40D45f74b",
  abi: parseAbi([
    "function getAddress(string fullName) view returns (address)",
    "function getName(address addr) view returns (string)",
  ]),
} as const;

// XNS namespaces are part of the name, never destination chain labels.
export function isXnsName(name: string): boolean {
  if (name.length > 41) return false;
  const parts = name.split("@");
  return parts.length === 2 && parts.every((part) =>
    part.length <= 20 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(part)
  );
}

export async function resolveXnsAddress(name: string): Promise<Address | null> {
  if (!isXnsName(name)) return null;
  const client = await getMainnetNameServiceClient();
  const address = await client.readContract({
    ...xnsRegistry, functionName: "getAddress", args: [name],
  });
  return address === zeroAddress ? null : address;
}
