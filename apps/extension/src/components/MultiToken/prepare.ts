import { applyNativeMax } from "../Swap/nativeMax";
import type { FeePaymentTokenId } from "@/chrome/feePayment/tokens";
import { BUNGEE_NATIVE_TOKEN } from "@walletchan/shared/bungee";
import { isAddress, zeroAddress } from "viem";
import { isDirectSigningAccountType, type DirectSigningAccountType } from "@/chrome/accounts/accountTypePolicy";
import { fetchOnchainBalances } from "@/chrome/portfolio/onchainBalances";
import { getPortfolioTokenKey } from "@/chrome/portfolio/hiddenTokens";
import { buildTransferTx } from "@/chrome/transferUtils";
import { prepareSameChainSwap } from "../Swap/prepareSameChainSwap";
import { prepareBridgeSwap } from "../Swap/prepareBridgeSwap";
import { buildSwapBatchPlan } from "../Swap/swapBatchPlan";
import type { PreparedAccountLock, PreparedSwapTxEntry } from "../Swap/swapViewTypes";
import { amountIssue, assetKey, groupByNetwork, isFunded, MAX_INPUTS, units,
  type Group, type InputAsset, type Output, type Price } from "./model";

export type Signer = PreparedAccountLock & { accountType: DirectSigningAccountType };
export type Review = {
  payments?: import("../Transfer/model/distribution").Payment[];
  groups: Group[];
  output: Output | null;
  recipient: string | null;
  signer: Signer;
  expiresAt: number;
};

export async function prepare({
  items, output, recipient, prices, signer, network, toast, rescue, feeToken = "native",
}: {
  rescue?: boolean;
  feeToken?: FeePaymentTokenId;
  items: InputAsset[];
  output: Output | null;
  recipient: string | null;
  prices: Price[];
  signer: Signer;
  network: (id: number) => string;
  toast: Parameters<typeof prepareSameChainSwap>[0]["toast"];
}): Promise<Review> {
  if (!isDirectSigningAccountType(signer.accountType) || !signer.accountId) throw Error("Select a signing account");
  if (items.length < 2 || items.length > MAX_INPUTS ||
      new Set(items.map(({ token }) => assetKey(token))).size !== items.length ||
      items.some((item) => !isFunded(item.token) || amountIssue(item))) throw Error("Check token amounts");
  if ((!output || rescue) && (!recipient || !isAddress(recipient, { strict: false }) || recipient === zeroAddress)) {
    throw Error("Check recipient address");
  }
  if (!output) {
    const balances = await fetchOnchainBalances(signer.fromAddress, items.map((item) => item.token),
      { preserveZeroBalanceTokens: true });
    for (const { token, amount } of items) {
      const live = balances.tokens.find((value) => assetKey(value) === assetKey(token));
      if (!balances.verifiedTokenKeys.has(getPortfolioTokenKey(token.chainId, token.contractAddress)) ||
          !live || amountIssue({ token: live, amount })) {
        throw Error("Check the available " + token.symbol + " balance on " + network(token.chainId));
      }
    }
  }
  // A slow review or hardware prompt must never silently replace approved calldata.
  let expiresAt = output ? Date.now() + 90_000 : Infinity;
  const buildLeg = async (item: InputAsset, index: number) => {
    const { token, amount } = item;
    const { chainId, symbol } = token;
    if (!output) {
      const parts = buildTransferTx({ ...token, to: recipient!, amount });
      const entry: PreparedSwapTxEntry = {
        tx: { ...parts, chainId, from: signer.fromAddress },
        ...(rescue && { rescueOutput: {
          recipient: recipient!, chainId, minimum: units(amount, token.decimals).toString(),
          token: token.contractAddress === "native" ? BUNGEE_NATIVE_TOKEN : token.contractAddress,
        } }),
        origin: "Send " + symbol, favicon: token.logoUrl ?? null,
        functionName: token.contractAddress === "native" ? undefined : "transfer",
      };
      return { ...item, transactions: [entry] };
    }
    const options = {
      ...(rescue && { rescueRecipient: recipient! }),
      ...signer, sellToken: token, sellTokenAmount: amount, buyTokenInfo: output.info,
      buyTokenAddress: output.address, buyTokenLogoURI: output.logo,
      slippageBps: output.slippageBps, deferBatch: true, toast,
    };
    const indicativeQuote = prices[index]?.indicative;
    const plan = chainId !== output.chainId
      ? await prepareBridgeSwap({ ...options, sellChainId: chainId, buyChainId: output.chainId,
          resolvedBuyChainName: network(output.chainId) })
      : indicativeQuote && await prepareSameChainSwap({ ...options, chainId });
    if (!plan || !/^\d+$/.test(plan.quote.buyAmount) || BigInt(plan.quote.buyAmount) <= 0n ||
        !/^\d+$/.test(plan.quote.minBuyAmount) ||
        BigInt(plan.quote.sellAmount) !== units(amount, token.decimals)) {
      throw Error("Check the balance and route for " + symbol + " on " + network(chainId));
    }
    expiresAt = Math.min(expiresAt, plan.expiresAt ?? Infinity);
    return { ...item, quote: plan.quote, transactions: plan.transactions };
  };
  const rows = await Promise.all(items.map(buildLeg));
  const groupLegs = async (chainId: number, legs: Group["legs"]): Promise<Group> => {
    const transactions = legs.flatMap((leg) => leg.transactions);
    const ids = transactions.flatMap((entry) => entry.bridge?.requestHash ?? []);
    if (new Set(ids).size !== ids.length) throw Error("Duplicate bridge route. Refresh quotes.");
    const batch = rescue ? { batchTx: null, delegation: null } : await buildSwapBatchPlan({ transactions, chainId, ...signer });
    return { ...batch, chainId, chainName: network(chainId), transactions, legs };
  };
  const networks = groupByNetwork(rows);
  const groups = await Promise.all([...networks].map(async ([chainId, legs]) => {
    const group = await groupLegs(chainId, legs);
    const native = legs.find(leg => leg.nativeMax && leg.token.contractAddress === "native");
    if (!native || rescue) return group;
    const adjusted = await applyNativeMax(group, native.amount, native.token.decimals,
      networks.size > 1 || feeToken === "native", async amount => {
        // Keep the other routes intact and encode the batch with the new native leg.
        const next = await buildLeg({ token: native.token, amount }, rows.indexOf(native));
        return groupLegs(chainId, legs.map(leg => leg === native ? next : leg));
      });
    if (!adjusted) throw Error("Could not update MAX on " + network(chainId));
    return adjusted;
  }));
  // A MAX adjustment in another network may have shortened the shared review.
  if (output) {
    if (!Number.isSafeInteger(expiresAt) || Date.now() >= expiresAt) throw Error("Quotes expired before submission.");
    for (const group of groups) for (const entry of group.transactions) entry.reviewExpiresAt = expiresAt;
  }
  return { groups, recipient, output, signer, expiresAt };
}
