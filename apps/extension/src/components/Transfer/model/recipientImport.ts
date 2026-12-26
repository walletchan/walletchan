import { isAddress, zeroAddress } from "viem";
import { units } from "../../MultiToken/model";

export interface ImportedRecipient {
  recipient: string;
  amount: string;
}

export function parseRecipientList(input: string, decimals: number, isName: (value: string) => boolean) {
  const entries: ImportedRecipient[] = [];
  const seen = new Set<string>();
  let total = 0n;
  for (const [index, raw] of input.split(/\r\n?|\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const prefix = "Line " + (index + 1) + " · ";
    const parts = line.match(/^([^\s,=]+)(?:\s*[,=]\s*|\s+)([^\s,=]+)$/u);
    if (!parts) throw Error(prefix + "Enter one recipient and amount.");
    const [, recipient, amount] = parts;
    const key = recipient.toLowerCase();
    if (key === zeroAddress || (!isAddress(recipient, { strict: false }) && !isName(recipient)))
      throw Error(prefix + "Check the address or name.");
    if (seen.has(key)) throw Error(prefix + "Combine amounts for the same recipient.");
    const value = units(amount, decimals);
    if (!value) throw Error(prefix + "Check the amount and token precision.");
    total += value;
    if (total >= 2n ** 256n) throw Error(prefix + "Total exceeds the token amount limit.");
    seen.add(key);
    entries.push({ recipient, amount });
  }
  return { entries, total };
}
