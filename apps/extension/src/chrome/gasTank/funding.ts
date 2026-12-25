import { tankKey } from "./registry";
import { createPublicClient, maxUint256 } from "viem";
import { secureHttpTransport } from "../network/rpcClient";
import { getStoredResolvedChainById } from "@/lib/chains";
import { isDirectSigningAccount } from "../accounts/accountTypePolicy";
import { resolveLockedSwapAccount } from "../transactions/swaps/accountPolicy";
import { encodeBatchCalls } from "../batch/batchTxEncoding";
import type { DelegationReview } from "../delegation/review";
import { handleExecuteSwapAtomicPK } from "../transactions/swaps/atomic";
import { handleExecuteSwapBatch } from "../transactions/swaps/batch";
import { handleExecuteSwapDirect } from "../transactions/swaps/direct";
import { handleExecuteSwapWithFeeToken } from "../transactions/swaps/feePayment";
import { assertTank, resolveTank } from "./snapshot";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import { bindSwapReviewGuard, reviewedBatchCalls } from "../transactions/swaps/review";
import { getFeeTokenBalanceAtRpc } from "../feePayment/chainState";
import { BASE, USDC } from "./policy";
import { fundingRoute, type FundingInput } from "./fundingRoute";

async function source(accountId: string, fromAddress: string, chainId: number) {
  const lock = { accountId, fromAddress };
  const locked = await resolveLockedSwapAccount(lock);
  if (!locked.ok || !isDirectSigningAccount(locked.account)) throw Error("Invalid payer");
  const chain = await getStoredResolvedChainById(chainId);
  const base = chainId === BASE ? chain : await getStoredResolvedChainById(BASE);
  if (!chain?.rpcUrl || (chain.hidden && chainId !== BASE) || chain.isCustom || !base?.rpcUrl || base.isCustom) throw Error("Invalid network");
  return { lock, chainName: chain.name, rpc: chain.rpcUrl, type: locked.account.type };
}

async function prepare(accountId: string, payerId: string, from: string, input: FundingInput, tankId: unknown) {
  const tank = await resolveTank(accountId);
  if (tankId !== undefined && tankId !== tankKey(tank)) throw Error("Seed changed");
  const payer = await source(payerId, from, input.chainId);
  await assertTank(tank);
  const route = await fundingRoute(input, from, tank);
  await assertTank(tank);
  if (Date.now() >= route.expiresAt) throw Error("Expired");
  return { tank, payer, input, route };
}
const reviews = new Map<string, Awaited<ReturnType<typeof prepare>>>();

export async function handleFunding(message: Record<string, unknown>) {
  const { accountId, payerId, from, action, id } = message;
  if (typeof accountId !== "string" || typeof payerId !== "string" ||
      typeof from !== "string" || !accountId || !payerId) return { success: false };
  for (const [key, q] of reviews) if (Date.now() >= q.route.expiresAt) reviews.delete(key);
  if (action === "quote") {
    const q = await prepare(accountId, payerId, from, message.input as FundingInput, message.tankId);
    if (reviews.size >= 32) reviews.delete(reviews.keys().next().value!);
    const key = crypto.randomUUID();
    reviews.set(key, q);
    return { success: true, id: key, ...q.route };
  }
  if (action !== "confirm" || typeof id !== "string") return { success: false };
  const q = reviews.get(id);
  if (!q || q.tank.accountId !== accountId || q.payer.lock.accountId !== payerId ||
      q.payer.lock.fromAddress !== from || q.route.output !== message.output ||
      q.route.minimum !== message.minimum || q.input.amount !== message.amount ||
      q.input.chainId !== message.chainId || q.input.token !== message.token) return { success: false };
  reviews.delete(id);
  const { entries, expiresAt } = q.route;
  const { chainId } = q.input;
  const payer = await source(payerId, from, chainId);
  await assertTank(q.tank);
  if (payer.rpc !== q.payer.rpc || payer.type !== q.payer.type || Date.now() >= expiresAt)
    return { success: false };
  const client = createPublicClient({
    transport: secureHttpTransport(payer.rpc, { timeout: 8000, retryCount: 0 }, { chainId, priority: "portfolio" }),
  });
  if (await client.getChainId() !== chainId) return { success: false };
  await assertTank(q.tank);
  if (q.route.kind === "direct") {
    const balance = await getFeeTokenBalanceAtRpc(payer.rpc, USDC, payer.lock.fromAddress as `0x${string}`);
    if (balance < BigInt(q.input.amount)) return { success: false };
    await assertTank(q.tank);
  }
  bindSwapReviewGuard(entries, () => assertCurrentMasterAuthorization(q.tank.epoch));
  if (message.feeToken !== "native") {
    if (typeof message.quoteId !== "string" || !message.quoteId) return { success: false };
    return handleExecuteSwapWithFeeToken({ accountLock: payer.lock, requestId: id, quoteId: message.quoteId,
      chainId, chainName: payer.chainName, originalTransactions: entries });
  }
  const gas = message.gas;
  const batched = message.batched === true;
  if (batched && entries.length < 2) return { success: false };
  const quantity = (v: unknown) => typeof v === "string" && /^(?:0x[0-9a-f]{1,64}|[0-9]{1,78})$/i.test(v) && BigInt(v) <= maxUint256;
  if (gas !== undefined && (!Array.isArray(gas) || gas.length !== (batched ? 1 : entries.length) ||
      gas.some(g => !quantity(g?.gasLimit) || !quantity(g.maxFeePerGas) || !quantity(g.maxPriorityFeePerGas) ||
        BigInt(g.gasLimit) === 0n || BigInt(g.maxPriorityFeePerGas) > BigInt(g.maxFeePerGas)))) return { success: false };
  // Reconstruct the exact reviewed calls from the worker quote. Never accept
  // replacement batch calldata or fall back to two sends after a batch failed.
  if (batched) {
    if (payer.type === "bankr") {
      return handleExecuteSwapBatch(encodeBatchCalls(reviewedBatchCalls(entries), from),
        entries, chainId, payer.chainName, payer.lock);
    }
    if ((payer.type !== "privateKey" && payer.type !== "seedPhrase") || !message.reviewedDelegation || !gas)
      return { success: false };
    return handleExecuteSwapAtomicPK({
      originalTransactions: entries, accountLock: payer.lock, chainId, chainName: payer.chainName,
      reviewedDelegation: message.reviewedDelegation as DelegationReview, gasOverrides: gas[0],
    });
  }
  if (message.reviewedDelegation) return { success: false };
  return handleExecuteSwapDirect(entries, payer.chainName, gas, payer.lock, { allowImpersonator: false });
}
