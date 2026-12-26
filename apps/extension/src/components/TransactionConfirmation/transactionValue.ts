export type ParsedTransactionValue =
  | { ok: true; wei: bigint }
  | { ok: false; raw: string };

export function parseTransactionValueWei(
  value: string | undefined,
): ParsedTransactionValue {
  if (!value || value === "0" || value === "0x0" || value === "0x") {
    return { ok: true, wei: 0n };
  }

  try {
    const wei = BigInt(value);
    return wei >= 0n ? { ok: true, wei } : { ok: false, raw: value };
  } catch {
    return { ok: false, raw: value };
  }
}
