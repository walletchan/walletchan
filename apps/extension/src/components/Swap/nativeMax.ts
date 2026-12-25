import { formatUnits, parseUnits } from "viem";
import type { GasEstimate } from "@/chrome/gasEstimation";
import { omitOuterValueForEip7702 } from "@/chrome/batchTxHandlers";
import { nativeGasReserve } from "../Transfer/model/nativeMaxAmount";
import type { PreparedSwapPlan } from "./swapViewTypes";

type Plan = Pick<PreparedSwapPlan, "transactions" | "batchTx" | "delegation">;
const unavailable = "Could not estimate gas for MAX. Retry or enter a smaller amount.";

async function estimatePlan({ transactions, batchTx, delegation }: Plan): Promise<GasEstimate[]> {
  const first = transactions[0].tx;
  const { from, chainId } = first;
  // Match SwapDecisionSummary even for a single leg: sequential simulation
  // includes the review gas buffer and treats router gas as a floor.
  if (!batchTx) {
    const results: GasEstimate[] = await chrome.runtime.sendMessage({
      type: "estimateBatchGasSequential", chainId, fromAddress: from,
      calls: transactions.map(({ tx: { to, data, value } }) => ({ to, data, value })),
    });
    if (!Array.isArray(results) || results.length !== transactions.length) throw Error(unavailable);
    return results.map((estimate, i) => {
      const gas = transactions[i].tx.gas;
      return gas && BigInt(gas) > BigInt(estimate.gasLimit)
        ? { ...estimate, gasLimit: gas } : estimate;
    });
  }
  const tx = { ...(delegation ? omitOuterValueForEip7702(batchTx) : batchTx), from, chainId };
  const estimate: GasEstimate = await chrome.runtime.sendMessage({
    type: "estimateGas", tx, accountAddress: from,
    ...(delegation?.needsAuth ? { eip7702Delegate: delegation.delegate, eip7702AuthCount: 1 } : {}),
  });
  return [estimate];
}

// Count inner debits once, including extra bridge payments on other legs.
// A 7702 batch's outer value is zero even when it contains native transfers.
function nativeDebit(plan: Plan) {
  return plan.transactions.reduce((sum, { tx }) => sum + BigInt(tx.value), 0n);
}

// A changed amount requires fresh calldata, not an edit to the transaction value.
export async function applyNativeMax<T extends Plan>(
  plan: T, amount: string, decimals: number, payNative: boolean,
  rebuild: (adjusted: string) => Promise<T | null>,
): Promise<T | null> {
  const principal = parseUnits(amount, decimals);
  let spendable = principal;
  let current = plan;
  let input = principal;
  // Re-quoting can change the router, bridge payment, batch and gas limit.
  // Only shrink the input and bound retries if the route keeps changing.
  for (let attempt = 0; attempt < 3; attempt++) {
    const total = nativeDebit(current);
    if (total < input) throw Error("Native amount does not match the prepared transaction.");
    let reserve = total - input;
    if (payNative) {
      for (const estimate of await estimatePlan(current)) {
        if (!estimate?.gasLimit) throw Error(unavailable);
        const cost = nativeGasReserve(estimate);
        if (!cost) throw Error(unavailable);
        reserve += cost;
        const live = BigInt(estimate.accountBalance);
        if (live < spendable) spendable = live;
      }
    }
    if (spendable <= reserve) throw Error("Insufficient native balance for fees.");
    if (input + reserve <= spendable) return current;
    if (attempt === 2) break;
    input = spendable - reserve;
    const refreshed = await rebuild(formatUnits(input, decimals));
    if (!refreshed) return null;
    current = refreshed;
  }
  throw Error("Route fees keep changing. Refresh the route or enter a smaller amount.");
}
