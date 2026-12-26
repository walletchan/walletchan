"use client";

import { SwapPageShell } from "../swap/SwapPageShell";
import { SwapCard } from "./components/SwapCard";

export default function SwapPage() {
  return (
    <SwapPageShell
      title="Buy Tokens on Base"
      description="Swap ETH for any token on Base. Powered by 0x aggregator for the best prices across all DEXs."
    >
      <SwapCard />
    </SwapPageShell>
  );
}
