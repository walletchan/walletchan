import { fetchTextBounded } from "../network/boundedHttp";
import {
  PREMIUM_RESPONSE_MAX_BYTES,
  PREMIUM_STATUS_API,
  PREMIUM_TIMEOUT_MS,
} from "./constants";
import { parsePremiumStatusResponse, type PremiumStatusResponse } from "./response";

export async function handleCheckPremiumStatus(address: string): Promise<PremiumStatusResponse> {
  const disabled: PremiumStatusResponse = {
    isPremium: false,
    balance: "0",
    sponsoredTransfersEnabled: false,
  };
  try {
    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
      return disabled;
    }
    const { response, text } = await fetchTextBounded(
      `${PREMIUM_STATUS_API}?address=${encodeURIComponent(address)}`,
      { method: "GET" },
      { timeoutMs: PREMIUM_TIMEOUT_MS, maxBytes: PREMIUM_RESPONSE_MAX_BYTES },
    );
    if (!response.ok) {
      return disabled;
    }
    return parsePremiumStatusResponse(text);
  } catch {
    return disabled;
  }
}
