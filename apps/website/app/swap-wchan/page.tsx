"use client";

import { SwapPageShell } from "../swap/SwapPageShell";
import { SwapCard } from "./components/SwapCard";

export default function SwapPage() {
  return (
    <SwapPageShell
      title="Swap ETH ↔ WCHAN"
      description="Swap directly through the WCHAN Uniswap V4 pool on Base."
    >
      <SwapCard />
    </SwapPageShell>
  );
}
