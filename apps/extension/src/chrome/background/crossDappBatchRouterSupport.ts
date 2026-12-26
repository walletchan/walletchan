import { feePaymentToken } from "./feePaymentToken";

export function crossDappFeePaymentArgs(
  message: Record<string, unknown>,
): ["native" | "token", string | undefined] {
  return [
    feePaymentToken(message.feePaymentToken),
    typeof message.feePaymentQuoteId === "string"
      ? message.feePaymentQuoteId
      : undefined,
  ];
}
