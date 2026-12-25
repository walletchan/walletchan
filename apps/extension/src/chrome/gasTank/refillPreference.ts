import { normalizeRefillAmount } from "@/constants/refillAmount";

export async function refillSize(): Promise<string> {
  const saved = await chrome.storage.local.get(["gasTankRefillUsd", "gasTankSmallRefill"]);
  return normalizeRefillAmount(saved.gasTankRefillUsd, "stored") ??
    (saved.gasTankSmallRefill === false ? "1.00" : "0.50");
}

export async function saveRefillSize(input: string): Promise<string> {
  const amount = normalizeRefillAmount(input);
  if (!amount) throw Error("Invalid refill amount");
  await chrome.storage.local.set({ gasTankRefillUsd: amount });
  return amount;
}
