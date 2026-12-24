import { DRIP_ADDRESSES } from "@walletchan/contract-addresses";
import { feeTierIndex, feeTiers } from "@walletchan/shared/feeTiers";
import { encodeFunctionData, erc20Abi, type Address } from "viem";

const publicRpc = "https://mainnet.base.org";

async function readShares(owner: Address): Promise<bigint | null> {
  const data = encodeFunctionData({ abi: erc20Abi, functionName: "balanceOf", args: [owner] });
  const urls = new Set([process.env.BASE_RPC_URL || process.env.NEXT_PUBLIC_BASE_RPC_URL, publicRpc]);
  for (const url of urls) {
    if (!url) continue;
    try {
      const response = await fetch(url, {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(2500),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0", id: 1, method: "eth_call",
          params: [{ to: DRIP_ADDRESSES[8453].wchanVault, data }, "latest"],
        }),
      });
      if (!response.ok) continue;
      const rpc = await response.json();
      if (!rpc.error && typeof rpc.result === "string" && /^0x[0-9a-f]{64}$/i.test(rpc.result)) {
        return BigInt(rpc.result);
      }
    } catch {
      // Try the public endpoint without logging addresses or private RPC URLs.
    }
  }
  return null;
}

// Always price from current on-chain shares, including requests from older wallets.
export async function resolveFeeBps(owner: Address | null) {
  const shares = owner ? await readShares(owner) : 0n;
  const tier = feeTiers[feeTierIndex(shares ?? 0n)];
  return {
    ...(shares === null && { feeTierFallback: true }),
    feeTier: tier.id,
    feeBps: String(tier.bps),
    feeDiscount: 100 - tier.bps * 100 / feeTiers[0].bps,
    isPremiumFee: tier.bps < feeTiers[0].bps,
  };
}

export function appliedFee(fee: Awaited<ReturnType<typeof resolveFeeBps>>, exempt: boolean) {
  return exempt ? { ...fee, feeBps: "0", isPremiumFee: false, feeTierFallback: false } : fee;
}
