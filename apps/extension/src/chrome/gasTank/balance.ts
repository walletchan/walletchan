import { BASE_USDC_ADDRESS } from "@walletchan/shared/contracts";
import { createPublicClient, erc20Abi, type Address } from "viem";
import { getStoredResolvedChainById } from "@/lib/chains";
import { secureHttpTransport } from "../network/rpcClient";
import { reviewBalance } from "../gas/reviewBalance";
import type { Tank } from "./snapshot";

const home = reviewBalance(15_000);
const picker = reviewBalance();

export function clearTankBalance() {
  home.clear();
  picker.clear();
}

const pending = new Map<string, Promise<bigint>>();

export async function readTankUsdc(address: Address, recheck: () => Promise<void>,
  review?: { tank: Tank; kind: "display" | "picker" | "quote" }): Promise<bigint> {
  const chain = await getStoredResolvedChainById(8453);
  if (!chain?.rpcUrl || chain.isCustom) throw new Error("Base unavailable");
  if (!review) {
    clearTankBalance();
    return readBalance(chain.rpcUrl, address, recheck, "execution");
  }
  const { accountId, group, epoch } = review.tank;
  const key = JSON.stringify([chain.rpcUrl, address, accountId, group, epoch]);
  // Either message can reach the worker first. Only review reads may join.
  const running = pending.get(key);
  if (running) return running;
  if (review.kind === "display") {
    // Home refreshes supersede older observations, including a previous picker read.
    clearTankBalance();
  } else {
    const recent = home.peek(key) ?? (review.kind === "quote" ? picker.take(key) : undefined);
    if (recent) return recent;
  }
  const read = readBalance(chain.rpcUrl, address, recheck, "review").finally(() => pending.delete(key));
  pending.set(key, read);
  if (review.kind === "display") return home.record(key, read);
  return review.kind === "picker" ? picker.record(key, read) : read;
}

async function readBalance(rpcUrl: string, address: Address, recheck: () => Promise<void>,
  purpose: "review" | "execution") {
  const client = createPublicClient({
    transport: secureHttpTransport(rpcUrl, { timeout: 8000, retryCount: 0 },
      { chainId: 8453, priority: "portfolio" }),
  });
  if (purpose === "execution" && await client.getChainId() !== 8453) throw new Error("Unexpected network");
  await recheck();
  return client.readContract({
    address: BASE_USDC_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [address],
  });
}
