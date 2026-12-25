import { useContext, useEffect, useState } from "react";
import { matchesReceipt, ReceiptLayoutContext } from "@/app/receiptLayout";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";

export function useReceiptPlaceholders(tx: CompletedTransaction, hasChanges: boolean) {
  const review = useContext(ReceiptLayoutContext);
  const layout = matchesReceipt(review, tx.id, tx.chainId) ? review : null;
  const [expired, setExpired] = useState<string>();
  const settling = tx.status === "success" && !hasChanges && !!layout?.rows?.length;
  useEffect(() => {
    if (!settling) return;
    const timeout = setTimeout(() => setExpired(tx.id), 8_000);
    return () => clearTimeout(timeout);
  }, [settling, tx.id]);
  const live = tx.status === "processing" || tx.status === "pending" || settling;
  const rows = live && !hasChanges && !tx.bridge && !tx.rescueMeta && !tx.detailsIncomplete &&
    tx.gasTank?.stage !== "failed" && tx.gasTank?.stage !== "paused" &&
    !tx.gasTank?.expired && expired !== tx.id ? layout?.rows : undefined;
  return { rows, calls: layout?.calls, submitted: !!layout };
}
