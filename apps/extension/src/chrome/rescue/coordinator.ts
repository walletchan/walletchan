import { getAddress, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { getStoredResolvedChainById } from "@/lib/chains";
import { getAccounts } from "../accounts/repository";
import { getLocalPrivateKeyForAccount } from "../accounts/localKeyResolver";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import { withStorageLock, WALLET_SECRET_OPERATION_LOCK_KEY } from "../storageLock";
import { getNextNonce, releaseUnusedNonce } from "../forceInclusion/nonceManager";
import { changeRescueAccount, reserveSubmission } from "./accounts";
import { contracts } from "./contracts";
import { lowFeeMessage, payerFundsMessage } from "./errors";
import { priceGuidedGas, type GasChoice } from "./guidedGas";
import { startReceiptPolling } from "../forceInclusion/receiptPoller";
import { addTxToHistory } from "../txHistoryStorage";
import { guidedRescueEntry, rescueHistoryMeta } from "./history";
import { signRescue } from "./envelope";
import { snapshot } from "./network";
import {
  isRescueEoaCode,
  RescueError,
  roles,
  validateAssets,
  type Review,
  type Selection,
  type RescueRecord,
} from "./policy";
import { rescueSubmission } from "./relay";
import { configuredRescueRelay, defaultRescueRelay, rescueRelays, supportsRescueChain } from "./capabilities";
import type { SponsoredPlan } from "./sponsoredRequests";
import type { SponsorSelection } from "./sponsoredTypes";

type Quote = {
  review: Review;
  epoch: string;
  rpc: string;
  payerCode?: string;
  recipientCode?: string;
  balance: bigint;
  payerNonce: number;
  sourceNonce: number;
  history?: ReturnType<typeof rescueHistoryMeta>;
  plan?: SponsoredPlan;
  documentId?: string;
};
const quotes = new Map<string, Quote>();
// Live verification only. Activity owns the persisted transaction.
const receipts = new Map<string, { epoch: string; record: RescueRecord }>();
export function currentReceipt(sourceId: string, chainId: number, epoch: string) {
  const entry = receipts.get(sourceId + ":" + chainId);
  return entry?.epoch === epoch ? entry.record : undefined;
}
let settingsVersion = 0;
export function invalidateRescueReviews() {
  settingsVersion++;
  quotes.clear();
  receipts.clear();
}
const now = () => Math.floor(Date.now() / 1000);

async function identities(input: Selection, plan?: SponsoredPlan) {
  const accounts = await getAccounts();
  const { source, payer, recipient } = roles(accounts, input);
  const from = getAddress(source.address);
  const sponsor = getAddress(payer.address);
  const chainId = input.chainId ?? 1;
  if (!supportsRescueChain(chainId)) throw new RescueError("No rescue route on this network.");
  const relay = input.relay ?? rescueRelays(chainId)[0];
  if (!rescueRelays(chainId).includes(relay) || (relay === "public" && !input.relay))
    throw new RescueError("Review the available rescue route.");
  if (
    accounts.some((a) => {
      const window = a.rescueWindows?.[chainId];
      return (
        window &&
        window.expires > now() &&
        (a.id === source.id || window.payer.toLowerCase() === sponsor.toLowerCase())
      );
    })
  )
    throw new RescueError("Wait for the previous rescue submission window to close.");
  if (plan && plan.target.kind !== "swap" && source.rescueWindows?.[chainId]?.requestId === plan.target.id)
    throw new RescueError("Already submitted. Check Activity.");
  return { from, sponsor, recipient, chainId, relay };
}

async function prepare(input: Selection & { fees?: GasChoice }, plan?: SponsoredPlan, phase: "review" | "confirm" = "review") {
  const identity = await identities(input, plan);
  const { from, sponsor, recipient, chainId } = identity;
  const assets =
    plan?.minimums ?? validateAssets(input.assets, [from, sponsor, recipient, ...Object.values(contracts)]);
  const state = await snapshot(from, sponsor, recipient, assets, chainId, plan?.minimums,
    phase, input.fees, plan?.calls, identity.relay);
  return { ...state, ...identity };
}

export async function reviewSponsored(input: SponsorSelection & { fees?: GasChoice }, epoch: string, documentId?: string) {
  const version = settingsVersion;
  const accounts = await getAccounts();
  const payer = accounts.find((a) => a.id === input.payerId);
  if (!payer) throw new RescueError("Select a gas payer.");
  const provisional = { ...input, recipient: getAddress(payer.address), assets: [] };
  const { source } = roles(accounts, provisional);
  const { sponsoredPlan } = await import("./sponsoredRequests");
  const plan = await sponsoredPlan(input, source, provisional.recipient);
  if (version !== settingsVersion) throw new RescueError("Account settings changed. Review again.");
  return createReview({ ...provisional, recipient: plan.recipient }, epoch, plan, documentId);
}

export function reviewRescue(input: Selection & { fees?: GasChoice }, epoch: string) {
  return createReview(input, epoch);
}

// Rotate the single-use review without renewing its expiry or changing the
// pinned accounts, route, asset balances or nonces. No RPC or signer access.
export function editRescueGas(id: string, choice: GasChoice, epoch: string): Review {
  const quote = quotes.get(id);
  if (!quote || quote.epoch !== epoch || quote.review.expires <= now() + 12)
    throw new RescueError("Review expired. Refresh to update fees.");
  const { chainId, relay, gasOptions } = quote.review;
  if (!chainId || !relay || !gasOptions || choice === undefined) throw new RescueError("Review gas again.");
  assertCurrentMasterAuthorization(epoch);
  const fees = priceGuidedGas(chainId, relay, gasOptions, quote.balance, choice);
  const review = { ...quote.review, ...fees, id: crypto.randomUUID() };
  quotes.delete(id);
  quotes.set(review.id, { ...quote, review });
  return review;
}

async function createReview(input: Selection & { fees?: GasChoice }, epoch: string, plan?: SponsoredPlan, documentId?: string): Promise<Review> {
  const version = settingsVersion;
  const state = await prepare(input, plan);
  if (version !== settingsVersion) throw new RescueError("Account settings changed. Review again.");
  const fees = state.guidedFees;
  if (!fees) throw new RescueError("Can’t calculate gas. Refresh to try again.");
  const expires = Math.min(now() + 120, Math.floor((plan?.deadline ?? Infinity) / 1000));
  if (expires <= now() + 12) throw new RescueError("Quote is expiring. Refresh and review again.");
  const review: Review = {
    chainId: state.chainId,
    relay: state.relay,
    ...(state.relay === "public" && defaultRescueRelay(state.chainId) !== "public"
      ? { customRpcHost: new URL(state.rpc).host }
      : {}),
    sourceId: input.sourceId,
    payerId: input.payerId,
    remember: input.remember,
    recipient: state.recipient,
    contractRecipient: !isRescueEoaCode(plan?.bridgeRecipientCode ?? state.recipientCode),
    source: state.from,
    payer: state.sponsor,
    id: crypto.randomUUID(),
    assets: state.assets,
    delegate: state.delegate,
    expires,
    ...fees,
    ...(plan && { callCount: plan.calls.length, forward: plan.forward }),
  };
  assertCurrentMasterAuthorization(epoch);
  // A popup and a wallet tab can independently price the same pending request.
  for (const [key, q] of quotes)
    if (
      q.review.expires <= now() ||
      (q.documentId === documentId && q.review.sourceId === input.sourceId && q.review.chainId === state.chainId)
    )
      quotes.delete(key);
  // Unfunded and underpriced reviews are editable but cannot be confirmed.
  quotes.set(review.id, {
    review,
    documentId,
    history: plan ? undefined : rescueHistoryMeta(review, input.assets),
    epoch,
    rpc: state.rpc,
    balance: state.balance,
    payerCode: state.payerCode,
    recipientCode: state.recipientCode,
    payerNonce: state.payerNonce,
    sourceNonce: state.sourceNonce,
    plan,
  });
  return review;
}

async function signer(id: string, address: Address) {
  const key = await getLocalPrivateKeyForAccount(id, "");
  if (!key) throw new RescueError("Unlock both accounts.");
  const account = privateKeyToAccount(key);
  if (account.address !== address) throw new RescueError("Signing account changed.");
  return account;
}

export async function confirmRescue(id: string, epoch: string, acknowledgeContract = false, remember?: boolean) {
  const version = settingsVersion;
  const quote = quotes.get(id);
  quotes.delete(id);
  if (!quote || quote.epoch !== epoch) throw new RescueError("Review expired. Review the selection again.");
  if (quote.review.insufficientFunds) throw new RescueError(payerFundsMessage(quote.review.chainId ?? 1));
  if (quote.review.feeTooLow) throw new RescueError(lowFeeMessage);
  if (quote.review.contractRecipient && acknowledgeContract !== true)
    throw new RescueError("Confirm the smart contract recipient before signing.");
  // The footer can change this local preference without replacing the
  // quote. The only account that can be saved is still the quoted signer.
  const savePayer = typeof remember === "boolean" ? remember : quote.review.remember;
  const run = () => execute(quote, version, savePayer);
  if (!quote.plan) return run();
  const { claimRequest } = await import("./sponsoredRequests");
  return claimRequest(quote.plan.target, run);
}

async function execute(quote: Quote, version: number, savePayer: boolean) {
  const { review, sourceNonce, payerNonce, plan, epoch } = quote;
  function guard() {
    assertCurrentMasterAuthorization(epoch);
    if (version !== settingsVersion) throw new RescueError("Account settings changed. Review again.");
    if (review.expires <= now() + 12) throw new RescueError("Review expired. Review the selection again.");
  }
  guard();
  await plan?.authorize();
  const state = await prepare(review, plan, "confirm");
  const { chainId, relay: route } = state;
  if (state.balance < BigInt(review.maxCost)) throw new RescueError(payerFundsMessage(chainId));
  if (state.baseFee + BigInt(review.tip) > BigInt(review.maxFee))
    throw new RescueError("Gas prices went up. Refresh to update the fee.");
  if (state.assets.some((a, i) => a.amount !== review.assets[i].amount))
    throw new RescueError("An asset balance changed. Refresh to review the new amount.");
  if (sourceNonce !== state.sourceNonce || payerNonce !== state.payerNonce)
    throw new RescueError("An account sent another transaction. Refresh to try again.");
  if (
    state.rpc !== quote.rpc ||
    state.from !== review.source ||
    state.sponsor !== review.payer ||
    state.delegate !== review.delegate ||
    state.payerCode !== quote.payerCode ||
    state.recipientCode !== quote.recipientCode
  )
    throw new RescueError("The network, account or delegation changed. Refresh to review again.");
  async function checkRoute() {
    const current = await getStoredResolvedChainById(chainId);
    if (!current || current.hidden || current.rpcUrl !== quote.rpc ||
        configuredRescueRelay(chainId, current.rescueUseRpc) !== route)
      throw new RescueError("Submission route changed. Review again.");
  }
  const submitted = await withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
    async function authorize(phase: "guard" | "sign" = "guard") {
      guard();
      const { from, sponsor } = await identities(review, plan);
      if (from !== review.source || sponsor !== review.payer) throw new RescueError("Account state changed.");
      await plan?.authorize(phase);
      await checkRoute();
      guard();
    }
    await authorize();
    const source = await signer(review.sourceId, review.source);
    const payer = await signer(review.payerId, review.payer);
    const reserved = await getNextNonce(review.payer, chainId);
    let dispatching = false;
    let rollback: ReturnType<typeof reserveSubmission> | undefined;
    try {
      if (reserved !== payerNonce) throw new RescueError("Payer nonce changed. Review again.");
      await authorize("sign");
      const raw = await signRescue(source, payer, {
        ...review,
        calls: plan?.calls,
        chainId,
        sourceNonce,
        payerNonce,
        gas: BigInt(review.gas),
        maxFeePerGas: BigInt(review.maxFee),
        maxPriorityFeePerGas: BigInt(review.tip),
      });
      const relay = rescueSubmission(raw, state.blockNumber, chainId, route, quote.rpc);
      await relay.simulate(authorize);
      await authorize();
      const record: RescueRecord = {
        hash: relay.hash,
        chainId,
        relay: route,
        payer: review.payer,
        recipient: review.recipient,
        assets: review.assets,
        before: state.before,
        ...(relay.maxBlock !== undefined && { maxBlock: String(relay.maxBlock) }),
        expires: review.expires,
      };
      await changeRescueAccount(review.sourceId, epoch, (account) => {
        rollback = reserveSubmission(account, chainId, {
          payer: record.payer,
          expires: record.expires,
          ...(plan && plan.target.kind !== "swap" && { requestId: plan.target.id }),
        }, savePayer ? review.payerId : undefined, plan?.forward ? review.recipient : undefined);
      });
      // From the instant the transport may send, even a timeout must retain both guards.
      const accepted = await relay
        .send(async () => {
          await plan?.authorize("send");
          await checkRoute();
          guard();
          dispatching = true;
        })
        .catch((error) => {
          if (!dispatching) throw error;
          return false;
        });
      receipts.set(review.sourceId + ":" + chainId, { epoch, record });
      return { record, accepted };
    } finally {
      if (!dispatching) {
        releaseUnusedNonce(review.payer, chainId, reserved);
        await rollback?.();
      }
    }
  });
  const hash = submitted.record.hash;
  let txIds: string[] = [];
  if (plan) {
    txIds = await plan.complete(hash, submitted.accepted).catch(() => []);
  } else if (quote.history) {
    // A local storage failure after dispatch must never invite a second send.
    try {
      const entry = await addTxToHistory(guidedRescueEntry(review, quote.history, hash, submitted.accepted));
      txIds = [entry.id];
      if (entry.status === "pending") startReceiptPolling(entry.id, hash, entry.chainId);
    } catch {
      console.warn("[rescue] Could not save the submitted transaction to Activity");
    }
  }
  return { ...submitted, hash, txIds };
}
