import type { CompletedTransaction } from "@/chrome/txHistoryStorage";
import { needsWalletConnectCheck, type ActivityStatusModel } from "./activityModel";
import { refillStatus } from "./refillStatus";

export interface ActivityStatusLabelProps {
  label: string;
  tone: "success" | "info" | "warning" | "error" | "muted";
  isPending?: boolean;
  icon?: "hourglass";
}

export function activityStatusLabel(tx: CompletedTransaction, model: ActivityStatusModel): ActivityStatusLabelProps {
  const refill = refillStatus(tx);
  if (refill) return refill;
  if (model.privacyShield) {
    const { statusLabel, tone, pending } = model.privacyShield;
    return { label: statusLabel, tone, isPending: pending };
  }
  if (tx.bridge?.routes?.length && tx.status === "success") {
    const routes = tx.bridge.routes;
    const delivered = routes.filter((route) => [3, 4].includes(route.bungeeStatusCode ?? 0)).length;
    return {
      label: delivered + "/" + routes.length + " delivered",
      tone: model.isBridgePendingDest ? "info" : model.bridgeFulfilled ? "success" : "warning",
      isPending: model.isBridgePendingDest,
    };
  }
  if (model.isBridgePendingDest) return { label: "Bridging", tone: "info", isPending: true };
  if (model.isBridge && model.bridgeFulfilled) return { label: "Complete", tone: "success" };
  if (model.isBridge && model.bridgeRefunded) return { label: "Refunded", tone: "error" };
  if (model.isBridge && model.bridgeFailedTerminal) {
    return { label: model.bridgeCode === 5 ? "Expired" : "Cancelled", tone: "error" };
  }
  if (model.isForcePendingL1) return { label: "L1 pending", tone: "info", isPending: true };
  if (model.isForcePendingL2) return { label: "L2 pending", tone: "info", isPending: true };
  switch (tx.status) {
    case "processing": return { label: "Processing", tone: "info", isPending: true };
    case "pending": return { label: tx.broadcastUncertain ? "Verifying broadcast" : "Pending", tone: "info", isPending: true };
    case "success": return { label: "Confirmed", tone: "success" };
    case "dropped": return { label: "Dropped", tone: "warning" };
    case "failed": {
      if (needsWalletConnectCheck(tx)) return { label: "Check wallet", tone: "warning" };
      if (!model.isForceInclusion) return { label: "Failed", tone: "error" };
      const distinct = tx.txHash && tx.txHash !== tx.forceInclusionMeta!.l1TxHash;
      return { label: distinct ? "L2 failed" : "L1 failed", tone: "error" };
    }
  }
}
