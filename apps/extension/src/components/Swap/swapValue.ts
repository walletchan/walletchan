import { maxUint256 } from "viem";

/** Validate the native debit of each firm call before grouping or encoding it. */
export function reviewedSwapValue(
  raw: string,
  sellToken: string,
  sellAmount: string,
  route: "swap" | "bridge",
): `0x${string}` {
  if (typeof raw !== "string" || !/^(?:[0-9]{1,78}|0x[0-9a-f]{1,64})$/i.test(raw)) {
    throw Error("Invalid native value in quote");
  }
  const value = BigInt(raw);
  const principal = sellToken === "native" ? BigInt(sellAmount) : 0n;
  // Bridge routes may also charge a native fee, shown separately at review.
  if (value > maxUint256 || value < principal || (route === "swap" && value !== principal)) {
    throw Error("Quote transaction value does not match the selected amount");
  }
  return `0x${value.toString(16)}`;
}
