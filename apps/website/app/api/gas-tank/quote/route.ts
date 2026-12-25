import { validRefillAmount } from "@walletchan/shared/gasTank";
import { isAddress, zeroAddress } from "viem";

// Per-instance burst protection. No wallet addresses are kept in the limiter.
const limits = new Map<string, number>();
let reset = 0;
function allowed(request: Request) {
  const now = Date.now();
  if (now >= reset) { limits.clear(); reset = now + 60000; }
  const ip = request.headers.get("x-vercel-forwarded-for") || "local";
  const used = limits.get(ip) ?? 0;
  if (used >= 12 || limits.size >= 10000) return false;
  limits.set(ip, used + 1);
  return true;
}

// This endpoint only prices an exact native refill. No signatures, calldata,
// arbitrary upstream URLs, affiliate options or signing authority enter it.
export async function POST(request: Request) {
  const fail = (status: number) => Response.json({ error: "Refill unavailable" }, { status });
  const key = process.env.RELAY_API_KEY;
  if (!key) return fail(503);
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 512) return fail(400);
  try {
    const raw = await request.text();
    if (raw.length > 512) return fail(400);
    const input = JSON.parse(raw);
    const { user, recipient, amount, destinationChainId } = input;
    if (Object.keys(input).length !== 4 || !isAddress(user) || !isAddress(recipient) ||
        user === zeroAddress || recipient === zeroAddress || user.toLowerCase() === recipient.toLowerCase() ||
        !validRefillAmount(destinationChainId, amount))
      return fail(400);
    if (!allowed(request)) return fail(429);
    const result = await fetch("https://api.relay.link/quote/v3", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
      headers: { "content-type": "application/json", "x-api-key": key },
      body: JSON.stringify({ user, recipient, refundTo: user, originChainId: 8453, destinationChainId,
        originCurrency: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", destinationCurrency: zeroAddress,
        amount, tradeType: "EXACT_OUTPUT", slippageTolerance: "50", usePermit: true, useMulticallAuthorization: true, includeProtocolData: true }),
    });
    if (result.status === 400) {
      // Forward only the actionable code, never provider text or request details.
      const body = await result.text();
      if (body.length <= 65536 && JSON.parse(body)?.errorCode === "AMOUNT_TOO_LOW")
        return Response.json({ errorCode: "AMOUNT_TOO_LOW" }, { status: 422 });
    }
    if (!result.ok) return fail(result.status === 429 ? 429 : 502);
    const body = await result.text();
    if (body.length > 65536) return fail(502);
    return Response.json(JSON.parse(body), { headers: { "Cache-Control": "no-store" } });
  } catch { return fail(502); }
}
