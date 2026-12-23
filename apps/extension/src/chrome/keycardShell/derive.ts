import { secp256k1 } from "@noble/curves/secp256k1.js";
import { HDKey } from "@scure/bip32";
import { bytesToHex } from "viem";
import { publicKeyToAddress } from "viem/accounts";
import { checkIndex } from "./identity";
import { decodeShellMap, untag } from "./protocol";

export function parseShellExport(hex: string) {
  const fields = decodeShellMap(hex);
  const pub = fields.get(3);
  const chain = fields.get(4);
  const origin = untag(fields.get(6), 304);
  const info = fields.has(5) ? untag(fields.get(5), 305) : undefined;
  const children = fields.has(7) ? untag(fields.get(7), 304) : undefined;
  const pattern = children instanceof Map ? children.get(1) : undefined;
  const invalid = new Error("Scan the Ethereum account export on your Keycard Shell.");
  if (fields.has(1) || fields.get(2) !== false || !(pub instanceof Uint8Array) || pub.length !== 33 ||
      !(chain instanceof Uint8Array) || chain.length !== 32 || !(origin instanceof Map) ||
      (fields.has(5) && (!(info instanceof Map) || info.get(1) !== 60 || info.get(2) !== 0)) ||
      (fields.has(7) && (!Array.isArray(pattern) || pattern.length !== 1 || pattern[0] !== false))) throw invalid;
  const path = origin.get(1);
  const fingerprint = origin.get(2);
  if (!Array.isArray(path) || path.length !== 6 || path[0] !== 44 || path[1] !== true ||
      path[2] !== 60 || path[3] !== true || path[5] !== true || (origin.has(3) && origin.get(3) !== 3) ||
      !Number.isSafeInteger(fingerprint) || fingerprint < 1 || fingerprint > 0xffffffff) throw invalid;
  const account = checkIndex(path[4]);
  const deviceId = Number(fingerprint).toString(16).padStart(8, "0");
  const root = new HDKey({ publicKey: pub, chainCode: chain });
  const parent = children ? root : root.deriveChild(0);
  if (!children && parent.index !== 0) throw invalid;
  const prefix = `m/44'/60'/${account}'/${children ? "" : "0/"}`;
  return {
    deviceId,
    prefix,
    derive(index: number): { address: `0x${string}`; hdPath: string; hdIndex: number } {
      const child = parent.deriveChild(checkIndex(index));
      if (child.index !== index || !child.publicKey) throw invalid;
      const key = secp256k1.Point.fromBytes(child.publicKey).toBytes(false);
      return { address: publicKeyToAddress(bytesToHex(key)) as `0x${string}`, hdPath: prefix + index, hdIndex: index };
    },
  };
}
