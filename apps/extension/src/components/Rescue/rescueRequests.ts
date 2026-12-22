import type { RescueRecord, Review } from "@/chrome/rescue/policy";
import type { Submitted } from "@/chrome/rescue/sponsoredTypes";

export async function request<T>(message: object): Promise<T> {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.success) throw Error(response?.error || "Could not contact WalletChan. Reopen Rescue funds.");
  return response.result;
}

export function confirmReview(review: Review, approved: boolean, remember?: boolean) {
  return request<Submitted & { record: RescueRecord }>({
    type: "confirmRescue",
    id: review.id,
    remember,
    acknowledgeContract: review.contractRecipient && approved,
  });
}

export function submissionMessage(record: RescueRecord) {
  return record.relay === "public" ? "Submitted via public RPC" : "Submitted privately";
}

export type RescueOutcome = { chainId: number } & (
  | { record: RescueRecord; accepted: boolean }
  | { error: string }
);
