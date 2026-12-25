import { mnemonicToSeedSync } from "@scure/bip39";
import { HDKey } from "@scure/bip32";
import { isValidMnemonic } from "./derivation";

export function visitHardenedNode<T>(
  phrase: string, components: readonly number[], use: (node: HDKey) => T,
): T {
  if (!components.length || components.some(n => !Number.isSafeInteger(n) || n < 0 || n > 0x7fffffff))
    throw new Error("Invalid hardened derivation path");
  if (typeof phrase !== "string" || phrase.length > 512 ||
      phrase !== phrase.trim().toLowerCase() || !isValidMnemonic(phrase))
    throw new Error("Invalid source seed phrase");
  const seed = mnemonicToSeedSync(phrase);
  let root: HDKey | undefined;
  let node: HDKey | undefined;
  try {
    root = HDKey.fromMasterSeed(seed);
    node = root;
    for (const component of components) {
      const next: HDKey = node!.deriveChild(0x80000000 + component);
      if (node !== root) node!.wipePrivateData();
      node = next;
    }
    if (!node?.privateKey) throw new Error("Hardened derivation failed");
    return use(node);
  } finally {
    node?.wipePrivateData();
    root?.wipePrivateData();
    seed.fill(0);
  }
}
