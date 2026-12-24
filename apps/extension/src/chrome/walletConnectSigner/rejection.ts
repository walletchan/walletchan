export const WALLET_REJECTION = "Rejected in the connected wallet";

export function isWalletRejection(message?: string) {
  return message === WALLET_REJECTION || message === WALLET_REJECTION + " No further calls were sent.";
}
