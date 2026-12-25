import { tankKey } from "./registry";
import { tankHistory } from "./activity";
import { executeWithdrawal } from "./execute";
import { prepareWithdrawal, type Review } from "./review";
import { resolveTank } from "./snapshot";

const reviews = new Map<string, Review>();

export async function handleWithdrawal(message: Record<string, unknown>) {
  const { accountId, action, recipient, amount, quoteId } = message;
  if (typeof accountId !== "string" || !accountId || accountId.length > 128)
    return { success: false };
  if (action === "history") {
    const tank = await resolveTank(accountId);
    if (message.tankId !== tankKey(tank)) throw Error("Seed changed");
    return tankHistory(tank);
  }
  for (const [id, item] of reviews) if (Date.now() >= item.expiresAt) reviews.delete(id);
  if (action === "quote") {
    const item = await prepareWithdrawal(accountId, recipient, amount, message.tankId);
    if (reviews.size >= 30) reviews.delete(reviews.keys().next().value!);
    reviews.set(item.id, item);
    return { success: true, quoteId: item.id, recipient: item.recipient, amount: item.amount.toString(),
      approval: item.prepared.approvalAmount?.toString() ?? null, balance: item.balance.toString(), fee: item.prepared.maximumTokenCost.toString(),
      needsAuthorization: item.needsAuthorization, expiresAt: item.expiresAt };
  }
  if (action !== "confirm" || typeof quoteId !== "string") return { success: false };
  const item = reviews.get(quoteId);
  if (!item || item.tank.accountId !== accountId || item.recipient !== recipient ||
      item.amount.toString() !== amount || message.fee !== item.prepared.maximumTokenCost.toString() ||
      message.approval !== (item.prepared.approvalAmount?.toString() ?? null) ||
      message.needsAuthorization !== item.needsAuthorization) return { success: false };
  reviews.delete(quoteId);
  return executeWithdrawal(item);
}
