/** Local review policy only. Safe signatures do not encode a WalletChan deadline. */
export class SafeSwapExpiredError extends Error {}

export function assertSafeSwapFresh({ swapExpiresAt }: { swapExpiresAt?: number }) {
  if (swapExpiresAt !== undefined &&
      (!Number.isSafeInteger(swapExpiresAt) || Date.now() >= swapExpiresAt)) {
    throw new SafeSwapExpiredError("Swap quote expired. Create a new swap to review fresh terms.");
  }
}
