import { decode, encode, type TagDecoder } from "cborg";
import { bytesToHex, concatBytes, hexToBytes, type Hex } from "viem";
import type { KeycardShellAccount } from "../types";

export type ShellRequest = {
  opId: string;
  account: KeycardShellAccount;
  data: Hex;
  kind: 1 | 2 | 3 | 4;
  chainId: number;
};

class Tagged {
  constructor(readonly tag: number, readonly value: unknown) {}
}

const tags: TagDecoder[] = [];
for (const tag of [37, 304, 305]) tags[tag] = value => new Tagged(tag, value);

export function untag(value: unknown, tag: number) {
  if (!(value instanceof Tagged) || value.tag !== tag) throw new Error("Unexpected Keycard QR field.");
  return value.value;
}

export function decodeShellMap(hex: string): Map<number, unknown> {
  // Account and signature exports are tiny. Bound work before CBOR parsing.
  if (typeof hex !== "string" || !/^0x(?:[a-f\d]{2}){1,512}$/i.test(hex)) throw new Error("Invalid Keycard QR size.");
  const result = decode(hexToBytes(hex as Hex), {
    tags, allowIndefinite: false, useMaps: true, rejectDuplicateMapKeys: true, allowBigInt: false, allowUndefined: false,
  });
  if (!(result instanceof Map)) throw new Error("Invalid Keycard QR format.");
  return result;
}

function uuidBytes(uuid: string) {
  return hexToBytes(`0x${uuid.replace(/-/g, "")}`);
}

export function buildShellRequest(request: ShellRequest, uuid: string) {
  const { account, chainId, data, kind } = request;
  if (!Number.isSafeInteger(chainId) || chainId < 1 || chainId > 0x7fffffff ||
      (kind === 1 && chainId > 0x7fffffed)) throw new Error("Unsupported Keycard Shell chain ID.");
  if (data.length > 2 + 2 * 180 * 128 || !/^0x(?:[a-f\d]{2})+$/i.test(data)) {
    throw new Error("Keycard Shell needs a nonempty payload that fits in 128 QR frames.");
  }
  const components = account.hdPath.split("/").slice(1).flatMap<number | boolean>(part =>
    [Number(part.replace("'", "")), part.endsWith("'")]);
  const path = new Map<number, unknown>([[1, components], [2, Number.parseInt(account.deviceId, 16)]]);
  // ERC-4527 seven-field map, UUID tag 37 and crypto-keypath tag 304.
  const bytes = concatBytes([
    Uint8Array.of(0xa7, 1, 0xd8, 37), encode(uuidBytes(uuid)),
    encode(2), encode(hexToBytes(data)), encode(3), encode(kind), encode(4), encode(chainId),
    Uint8Array.of(5, 0xd9, 1, 48), encode(path),
    encode(6), encode(hexToBytes(account.address as Hex)), encode(7), encode("WalletChan"),
  ]);
  if (bytes.length > 180 * 128) throw new Error("Request exceeds the Keycard Shell QR limit.");
  return bytesToHex(bytes);
}

export function parseShellSignature(hex: string, uuid: string, request: ShellRequest) {
  const fields = decodeShellMap(hex);
  const id = untag(fields.get(1), 37);
  if (!(id instanceof Uint8Array) || bytesToHex(id) !== bytesToHex(uuidBytes(uuid))) {
    throw new Error("Scan the signature for this request.");
  }
  const bytes = fields.get(2);
  if (!(bytes instanceof Uint8Array) || bytes.length < 65 || bytes.length > 68 ||
      (bytes.length > 65 && !bytes[64])) throw new Error("Invalid Keycard Shell signature length.");
  const r = bytesToHex(bytes.slice(0, 32));
  const s = bytesToHex(bytes.slice(32, 64));
  const order = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
  if (!BigInt(r) || BigInt(r) >= order || !BigInt(s) || BigInt(s) > order / 2n) {
    throw new Error("Invalid Keycard Shell signature.");
  }
  const v = Number(bytesToHex(bytes.slice(64)));
  const base = request.kind === 1 ? 35 + request.chainId * 2 : request.kind === 4 ? 0 : 27;
  if (v !== base && v !== base + 1) throw new Error("Wrong network or invalid Keycard Shell signature.");
  return { r, s, v: v - base };
}
