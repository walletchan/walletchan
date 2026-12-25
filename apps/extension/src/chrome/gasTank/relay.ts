import { fetchJsonBounded } from "../network/boundedHttp";
import { GAS_TANK_QUOTE_URL, RELAY_API_BASE as relay } from "@/constants/externalUrls";
import type { Hex } from "viem";
import { isHash, type RefillIntent } from "./relayPolicy";

async function json(url: string, body?: object, signal?: AbortSignal) {
  const {response, data} = await fetchJsonBounded(url, { signal, redirect: "error", credentials: "omit", cache: "no-store",
    ...(body && { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(body) }) }, {timeoutMs:12000, maxBytes:65536});
  if (url === GAS_TANK_QUOTE_URL && response.status === 422 &&
      data && typeof data === "object" && "errorCode" in data && data.errorCode === "AMOUNT_TOO_LOW")
    throw Error("Refill too small");
  if (!response.ok) throw Error(response.status === 429 ? "Relay busy" : "Relay unavailable");
  return data;
}

export function relayQuote(intent: RefillIntent, signal: AbortSignal): Promise<unknown> {
  return json(GAS_TANK_QUOTE_URL, { user: intent.tank, recipient: intent.recipient,
    destinationChainId: intent.chainId, amount: intent.wei }, signal);
}

// Send directly to Relay. Do not pass permits through WalletChan or follow
// URLs in the response. Only the second signature permits moving USDC.
export async function postPermit(requestId: Hex, kind: "multicall-authorization" | "eip3009", signature: Hex) {
  if (!isHash(requestId) || !/^0x[0-9a-f]{130}$/i.test(signature)) throw Error("Invalid permit");
  await json(relay + "/execute/permits/v2?signature=" + signature, { kind, requestId, api: "swap" });
}

export async function relayStatus(requestId: Hex) {
  if (!isHash(requestId)) throw Error("Invalid refill");
  const body = await json(relay + "/intents/status/v3?requestId=" + requestId);
  if (!body || typeof body !== "object") throw Error("Invalid Relay status");
  const result = body as Record<string, unknown>;
  const source = Array.isArray(result.inTxHashes) ? result.inTxHashes[0] : undefined;
  const destination = Array.isArray(result.txHashes) ? result.txHashes[0] : undefined;
  return {
    source: isHash(source) ? source : undefined,
    destination: result.status === "success" && isHash(destination) ? destination : undefined,
    ...(result.status === "refund" && isHash(destination) ? {refund:destination} : {}),
    refundPending: result.status === "refund",
    failed: result.status === "failure",
  };
}
