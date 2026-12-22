export interface DelegationReview {
  delegate: string;
  onchainDelegate: string | null;
  needsAuth: boolean;
}

/** Bind both the authorization target and the contract it would replace. */
export function matchesDelegationReview(
  review: DelegationReview | undefined,
  current: { delegate: string | null; onchainDelegate: string | null; needsAuthorization: boolean },
): boolean {
  return !!current.delegate && typeof review?.delegate === "string" &&
    review.delegate.toLowerCase() === current.delegate.toLowerCase() &&
    review.needsAuth === current.needsAuthorization &&
    (review.onchainDelegate === null || typeof review.onchainDelegate === "string") &&
    review.onchainDelegate?.toLowerCase() === current.onchainDelegate?.toLowerCase();
}
