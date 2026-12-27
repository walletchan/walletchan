import { fetchSocketSwap } from "./socketSwap";
import { NextRequest, NextResponse } from "next/server";
import { isAddress } from "viem";
import {
  detectWchanSwap,
  fetchWchanQuote,
  formatWchanResponse,
} from "./wchanRoute";
import { appliedFee, resolveFeeBps } from "./feeResolver";
import { resolveSwapFeeToken } from "./preferredFeeTokens";
import { ZEROX_SWAP_SUPPORTED_CHAIN_IDS } from "./supportedChains";

const ZEROX_API_KEY = process.env.ZEROX_API_KEY ?? "";
const ZEROX_BASE_URL = "https://api.0x.org";
const DEFAULT_CHAIN_ID = "8453"; // Base

const FEE_RECIPIENT = process.env.SWAP_FEE_RECIPIENT ?? "";

const NATIVE_PLACEHOLDER = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/** 0x expects `0xEeee...EEeE` for native ETH. Some clients send the zero
 *  address as a "native" sentinel — coerce so quotes don't fail. */
function normalizeNativeAddress(addr: string): string {
  return addr.toLowerCase() === ZERO_ADDRESS ? NATIVE_PLACEHOLDER : addr;
}

type Endpoint = "price" | "quote";

async function fetch0x(
  endpoint: Endpoint,
  chainId: string,
  sellToken: string,
  buyToken: string,
  sellAmount: string,
  feeBps: string,
  feeToken: string,
  taker?: string,
  slippageBps?: string,
  recipient?: string,
): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const params = new URLSearchParams({ chainId, sellToken, buyToken, sellAmount });

  if (taker) params.set("taker", taker);
  if (FEE_RECIPIENT && feeBps !== "0") {
    params.set("swapFeeRecipient", FEE_RECIPIENT);
    params.set("swapFeeBps", feeBps);
    params.set("swapFeeToken", feeToken);
  }
  if (slippageBps) params.set("slippageBps", slippageBps);
  // 0x validates whether an alternate recipient is supported on this route.
  if (recipient) params.set("recipient", recipient);

  const response = await fetch(
    `${ZEROX_BASE_URL}/swap/allowance-holder/${endpoint}?${params.toString()}`,
    { headers: { "0x-api-key": ZEROX_API_KEY, "0x-version": "v2" } },
  );

  const data = await response.json();
  return { ok: response.ok, data };
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function handleSwap(request: NextRequest, endpoint: Endpoint) {
  const { searchParams } = new URL(request.url);

  const sellTokenRaw = searchParams.get("sellToken");
  const buyTokenRaw = searchParams.get("buyToken");
  const sellAmount = searchParams.get("sellAmount");
  const taker = searchParams.get("taker");

  const executable = endpoint === "quote";
  if (!sellTokenRaw || !buyTokenRaw || !sellAmount || (executable && !taker)) {
    return NextResponse.json(
      { error: `Missing required parameters: sellToken, buyToken, sellAmount${executable ? ", taker" : ""}` },
      { status: 400 },
    );
  }

  const sellToken = normalizeNativeAddress(sellTokenRaw);
  const buyToken = normalizeNativeAddress(buyTokenRaw);

  if (
    sellToken.toLowerCase() !== NATIVE_PLACEHOLDER.toLowerCase() &&
    !isAddress(sellToken)
  ) {
    return NextResponse.json(
      { error: "Invalid sellToken address" },
      { status: 400 },
    );
  }
  if (
    buyToken.toLowerCase() !== NATIVE_PLACEHOLDER.toLowerCase() &&
    !isAddress(buyToken)
  ) {
    return NextResponse.json(
      { error: "Invalid buyToken address" },
      { status: 400 },
    );
  }

  // Preserve endpoint-specific validation order for requests with multiple errors.
  const recipient = searchParams.get("recipient") ?? undefined;
  const invalidRecipient = () => NextResponse.json({ error: "Invalid recipient address" }, { status: 400 });
  const invalidTaker = () => NextResponse.json({ error: "Invalid taker address" }, { status: 400 });
  if (executable) {
    if (!taker || !isAddress(taker)) return invalidTaker();
    if (recipient && !isAddress(recipient)) return invalidRecipient();
  }

  if (!/^\d+$/.test(sellAmount) || sellAmount === "0") {
    return NextResponse.json(
      { error: "sellAmount must be a positive integer" },
      { status: 400 },
    );
  }

  const chainIdParam = searchParams.get("chainId") ?? DEFAULT_CHAIN_ID;
  if (!ZEROX_SWAP_SUPPORTED_CHAIN_IDS.has(chainIdParam)) {
    return NextResponse.json(
      { error: `Unsupported chainId: ${chainIdParam}` },
      { status: 400 },
    );
  }

  const slippageBps = searchParams.get("slippageBps") ?? undefined;
  const slippageBpsNum = Number(slippageBps ?? "100");

  if (!executable && recipient && !isAddress(recipient)) return invalidRecipient();
  if (taker !== null && !isAddress(taker)) return invalidTaker();

  if ((slippageBps !== undefined && !/^\d+$/.test(slippageBps)) || slippageBpsNum > 10000) {
    return NextResponse.json({ error: "Invalid slippageBps" }, { status: 400 });
  }

  const fee = await resolveFeeBps(taker);
  const providerQuote = async () => {
    const socket = await fetchSocketSwap({
      chainId: chainIdParam, sellToken, buyToken, sellAmount,
      taker, recipient, slippageBps: slippageBpsNum, executable,
      feeRecipient: FEE_RECIPIENT, feeBps: fee.feeBps,
    }).catch(() => null);
    if (socket) return { ok: true, data: socket, status: 200 };
    if (!ZEROX_API_KEY) {
      return { ok: false, data: { error: "No swap provider available" }, status: 503 };
    }
    const result = await fetch0x(
      endpoint, chainIdParam, sellToken, buyToken, sellAmount, fee.feeBps,
      resolveSwapFeeToken(chainIdParam, sellToken, buyToken), taker ?? undefined,
      slippageBps, recipient,
    );
    return { ...result, status: result.ok ? 200 : 502 };
  };

  // Keep the fee-exempt WCHAN route in competition with the selected provider.
  const wchan = detectWchanSwap(chainIdParam, sellToken, buyToken);
  try {
    const [provider, custom] = await Promise.all([
      providerQuote().catch(() => null),
      wchan.isWchan && !recipient ? fetchWchanQuote(wchan.direction, sellAmount).catch(() => null) : null,
    ]);
    if (custom) {
      const output = provider?.ok ? provider.data.buyAmount : null;
      if (typeof output !== "string" || !/^\d+$/.test(output) || custom.amountOut > BigInt(output)) {
        const data = await formatWchanResponse({
          quote: custom, sellToken, buyToken, sellAmount, slippageBps: slippageBpsNum,
          taker: taker ?? undefined, includeTransaction: executable,
        });
        return NextResponse.json({ ...data, ...appliedFee(fee, true) });
      }
    }
    if (!provider) return NextResponse.json({ error: "Swap provider unavailable" }, { status: 502 });
    if (!provider.ok) return NextResponse.json(provider.data, { status: provider.status });
    return NextResponse.json({ ...provider.data, ...appliedFee(fee, !FEE_RECIPIENT) });
  } catch {
    return NextResponse.json({ error: `Failed to fetch ${endpoint}` }, { status: 500 });
  }
}
