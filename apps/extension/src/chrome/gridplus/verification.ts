import { recoverAddress, recoverMessageAddress, recoverTransactionAddress, serializeSignature, serializeTransaction, toHex,
  type Hex, type TransactionSerializable } from "viem";

/** Normalize SDK bigint/hex/byte fields without trusting its signer metadata. */
export function normalizeGridPlusSignature(value: unknown) {
  return normalizeSignature(value);
}

function normalizeSignature(value: unknown, legacyChainId?: number) {
  if (!value || typeof value !== "object") throw new Error("Gridplus returned no signature.");
  const row = value as Record<string, unknown>;
  const word = (field: unknown): Hex => {
    const text = field instanceof Uint8Array ? toHex(field) : field;
    if (typeof text !== "string" || !/^(0x)?[0-9a-fA-F]{1,64}$/.test(text)) throw new Error("Invalid Gridplus signature.");
    const n = BigInt(text.startsWith("0x") ? text : `0x${text}`);
    if (n <= 0n || n >= 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n) throw new Error("Invalid Gridplus signature.");
    return toHex(n, { size: 32 });
  };
  const r = word(row.r); const s = word(row.s);
  if (BigInt(s) > 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n) throw new Error("Noncanonical Gridplus signature.");
  let v = row.v;
  // SDK 4 returns EIP-155 v for legacy transactions. Only accept the reviewed chain.
  if (legacyChainId !== undefined && Number.isSafeInteger(legacyChainId) && legacyChainId > 0 &&
      (typeof v === "bigint" || (typeof v === "number" && Number.isSafeInteger(v))) && v >= 35) {
    const parity = BigInt(v) - 35n - 2n * BigInt(legacyChainId);
    if (parity !== 0n && parity !== 1n) throw new Error("Invalid Gridplus signature recovery value.");
    v = parity;
  }
  if (![0, 1, 27, 28, 0n, 1n, 27n, 28n].includes(v as number)) throw new Error("Invalid Gridplus signature recovery value.");
  const yParity = (Number(v) >= 27 ? Number(v) - 27 : Number(v)) as 0 | 1;
  return { r, s, yParity, v: BigInt(yParity + 27) };
}

function assertSigner(recovered: string, expected: string) {
  if (recovered.toLowerCase() !== expected.toLowerCase()) throw new Error("Gridplus signed with a different wallet or payload.");
}

export async function verifyGridPlusTransaction(transaction: TransactionSerializable, signature: unknown, address: string): Promise<Hex> {
  const normalized = normalizeSignature(signature, transaction.type === "legacy" ? transaction.chainId : undefined);
  const serialized = serializeTransaction(transaction, normalized);
  assertSigner(await recoverTransactionAddress({ serializedTransaction: serialized }), address);
  return serialized;
}

export async function verifyGridPlusMessage(message: Hex, signature: unknown, address: string): Promise<Hex> {
  const serialized = serializeSignature(normalizeGridPlusSignature(signature));
  assertSigner(await recoverMessageAddress({ message: { raw: message }, signature: serialized }), address);
  return serialized;
}

export async function verifyGridPlusDigest(hash: Hex, signature: unknown, address: string): Promise<Hex> {
  const serialized = serializeSignature(normalizeGridPlusSignature(signature));
  assertSigner(await recoverAddress({ hash, signature: serialized }), address);
  return serialized;
}
