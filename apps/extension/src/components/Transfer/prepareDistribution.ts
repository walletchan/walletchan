import { createPublicClient } from "viem";
import { secureHttpTransport } from "@/chrome/network/rpcClient";
import { getStoredRpcUrl } from "@/lib/chains";
import { fetchOnchainBalances } from "@/chrome/portfolio/onchainBalances";
import { getPortfolioTokenKey } from "@/chrome/portfolio/hiddenTokens";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { applyNativeMax } from "../Swap/nativeMax";
import { buildSwapBatchPlan } from "../Swap/swapBatchPlan";
import { assetKey, units } from "../MultiToken/model";
import type { Review, Signer } from "../MultiToken/prepare";
import { deployments, paymentCalls, splitEvenly, verifiedRuntime, type Payment } from "./model/distribution";

async function resolveDisperse(chainId: number) {
  const rpc = await getStoredRpcUrl(chainId);
  if (!rpc) throw Error("Select a working RPC for this network.");
  const client = createPublicClient({ transport: secureHttpTransport(rpc) });
  for (const address of deployments) {
    if (verifiedRuntime(await client.getCode({ address }))) return address;
  }
  throw Error("No verified Disperse contract on this network. Choose another network or send individually.");
}

export async function prepareDistribution(token: PortfolioToken, total: string, payments: Payment[],
  signer: Signer, chainName: string, nativeMax: boolean): Promise<Review> {
  const { chainId, decimals } = token;
  const balances = await fetchOnchainBalances(signer.fromAddress, [token], { preserveZeroBalanceTokens: true });
  const live = balances.tokens.find(t => assetKey(t) === assetKey(token));
  if (!live || !balances.verifiedTokenKeys.has(getPortfolioTokenKey(chainId, token.contractAddress)) ||
    units(live.balance, decimals) < units(total, decimals)) throw Error("Check the available balance on " + chainName);
  const direct = paymentCalls(token, signer.fromAddress, payments, total);
  const batch = await buildSwapBatchPlan({ transactions: direct, chainId, ...signer });
  const disperse = batch.batchTx ? undefined : await resolveDisperse(chainId);
  const build = async (amount: string, rows: Payment[]) => {
    const transactions = paymentCalls(token, signer.fromAddress, rows, amount, disperse);
    const plan = disperse || rows === payments ? batch : await buildSwapBatchPlan({ transactions, chainId, ...signer });
    if (!disperse && !plan.batchTx) throw Error("Batch settings changed. Review again.");
    return { ...plan, chainId, chainName, transactions, legs: [{ token, amount, transactions }], payments: rows };
  };
  const original = await build(total, payments);
  const group = nativeMax ? await applyNativeMax(original, total, decimals, true, async adjusted => {
    const amounts = splitEvenly(units(adjusted, decimals), payments.length, decimals);
    return build(adjusted, payments.map((p, i) => ({ ...p, amount: amounts[i] })));
  }) : original;
  if (!group) throw Error("Unable to reserve network fees.");
  return { groups: [group], payments: group.payments, recipient: null, signer, output: null, expiresAt: Infinity };
}
