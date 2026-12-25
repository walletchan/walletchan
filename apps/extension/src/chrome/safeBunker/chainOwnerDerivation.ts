import { visitHardenedNode } from "../mnemonic/hardenedNode";
import { bytesToHex, type Hex } from "viem";
import { privateKeyToAddress } from "viem/accounts";
import { bunkerOwnerPathComponents } from "./chainIdentity";

export function deriveBunkerChainOwner(phrase: string, chainId: number, index: number): Hex {
  return visitHardenedNode(phrase, bunkerOwnerPathComponents(chainId, index), node =>
    privateKeyToAddress(bytesToHex(node.privateKey!)).toLowerCase() as Hex);
}

/** No key cache or message route; mutable HD/seed buffers are wiped before awaiting use. */
export async function withBunkerChainOwnerKey<T>(
  phrase: string, chainId: number, index: number, use: (key: Hex) => Promise<T>,
): Promise<T> {
  return visitHardenedNode(phrase, bunkerOwnerPathComponents(chainId, index), node => use(bytesToHex(node.privateKey!)));
}
