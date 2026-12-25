import type { CompletedTransaction } from "@/chrome/txHistoryStorage";

export function refillStatus(tx: CompletedTransaction) {
  if (tx.status === "dropped" || tx.status === "success") return null;
  if (tx.gasTank?.refundUsdc) return {label:"Refill refunded",tone:"warning",isPending:false} as const;
  if (tx.gasTank?.expired && tx.gasTank.stage === "delayed")
    return {label:"Transaction expired",tone:"warning",isPending:false} as const;
  switch (tx.gasTank?.stage) {
    case "delayed": return { label: "Refill delayed", tone: "info", isPending: true } as const;
    case "locked": return { label: "Unlock required", tone: "warning", isPending: false } as const;
    case "refilling": return { label: "Refilling gas", tone: "info", isPending: true } as const;
    case "broadcasting": return { label: "Broadcasting", tone: "info", isPending: true } as const;
    case "paused":
      return tx.gasTank.expired
        ? { label: "Transaction expired", tone: "warning", isPending: false } as const
        : { label: "Not sent", tone: "warning", isPending: false } as const;
    case "failed": return { label: "Refill failed", tone: "error", isPending: false } as const;
    default: return null;
  }
}
