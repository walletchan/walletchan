import { useEffect, useState } from "react";
import type { FeePaymentQuoteSummary } from "@/components/FeePaymentSelector";
import type { PendingBatchTxRequest } from "@/chrome/erc5792Types";

export function useBatchPayment(request: PendingBatchTxRequest, disabled: boolean) {
  const [feePaymentToken, setFeePaymentToken] =
    useState<"native" | `0x${string}`>("native");
  const [feePaymentQuote, setFeePaymentQuote] = useState<
    FeePaymentQuoteSummary | null
  >(null);
  useEffect(() => {
    setFeePaymentToken("native");
    setFeePaymentQuote(null);
  }, [request.id, request.params.calls, disabled]);
  return { feePaymentToken, setFeePaymentToken, feePaymentQuote, setFeePaymentQuote };
}
