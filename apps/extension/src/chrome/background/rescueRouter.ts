import { runPendingRequestResolution } from "../requests/pendingRequestResolution";
import { captureDelegatedAuthorityMasterAuthorization } from "../delegatedAuthorityPolicy";
import { getAccountById } from "../accounts/repository";
import { setCompromised } from "../rescue/accounts";
import { editRescueGas, reviewRescue, reviewSponsored, confirmRescue, currentReceipt, invalidateRescueReviews } from "../rescue/coordinator";
import { outcome } from "../rescue/network";
import { rescueMessage } from "../rescue/errors";
import { RescueError, RescueWindowError } from "../rescue/policy";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";

export const BACKGROUND_RESCUE_MESSAGE_TYPES = [
  "setCompromised",
  "reviewRescue",
  "reviewSponsoredRescue",
  "confirmRescue",
  "rescueStatus",
] as const;

async function handle(message: any, documentId?: string) {
  const epoch = await captureDelegatedAuthorityMasterAuthorization().catch(() => {
    throw new RescueError("Unlock with the master password or biometrics to rescue funds.");
  });
  switch (message.type) {
    case "setCompromised":
      await setCompromised(message.accountId, message.enabled, epoch, message.recipient);
      invalidateRescueReviews();
      return;
    case "reviewSponsoredRescue":
      return reviewSponsored(message.selection, epoch, documentId);
    case "reviewRescue":
      if (message.reviewId !== undefined) return editRescueGas(message.reviewId, message.fees, epoch);
      return reviewRescue(message.selection, epoch);
    case "confirmRescue":
      return confirmRescue(message.id, epoch, message.acknowledgeContract, message.remember);
    case "rescueStatus": {
      const account = await getAccountById(message.accountId);
      const record = account?.compromised ? currentReceipt(account.id, message.chainId, epoch) : undefined;
      if (!record || record.hash !== message.hash) {
        assertCurrentMasterAuthorization(epoch);
        return { status: "Check Activity for confirmation." };
      }
      const status = await outcome(record);
      assertCurrentMasterAuthorization(epoch);
      return { status };
    }
    default:
      throw new RescueError("Unsupported rescue request.");
  }
}

export function routeRescue(message: unknown, reply: (response: unknown) => void, documentId?: string) {
  // The review is consumed before signing. Even an uncertain submission has a
  // durable nonce guard, so a handled failure must release the wallet reset barrier.
  void runPendingRequestResolution({
    family: "internalOperation",
    requestId: "rescue:" + crypto.randomUUID(),
    action: "confirm",
    resolve: async () => {
      try {
        return { success: true, result: await handle(message, documentId) };
      } catch (error) {
        const type = (message as { type?: string })?.type;
        const fallback = type === "reviewRescue" || type === "reviewSponsoredRescue"
          ? "Can’t prepare this rescue. Refresh to try again."
          : type === "rescueStatus"
            ? "Can’t check the transaction yet. Try again in a moment."
            : type === "setCompromised"
              ? "Can’t update this account. Unlock the wallet and try again."
              : "Can’t confirm the rescue. Check Activity before trying again.";
        if (error instanceof RescueWindowError)
          return { success: false, error: error.message, retryAt: error.retryAt };
        return { success: false, error: rescueMessage(error, fallback) };
      }
    },
    conflictResult: () => ({ success: false, error: "Wallet reset in progress." }),
  }).then(reply);
}
