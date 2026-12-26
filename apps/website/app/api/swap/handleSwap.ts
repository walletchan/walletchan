import { NextRequest, NextResponse } from "next/server";
import { isAddress } from "viem";
import {
  detectWchanSwap,
  fetchWchanQuote,
  compareBestRoute,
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

  if (endpoint === "quote" && taker) params.set("taker", taker);
  if (FEE_RECIPIENT && feeBps !== "0") {
    params.set("swapFeeRecipient", FEE_RECIPIENT);
    params.set("swapFeeBps", feeBps);
    params.set("swapFeeToken", feeToken);
  }
  if (endpoint === "price" && taker) params.set("taker", taker);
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

  if (!ZEROX_API_KEY) {
    return NextResponse.json(
      { error: "0x API key not configured" },
      { status: 500 },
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
  const slippageBpsNum = slippageBps && /^\d+$/.test(slippageBps) ? Number(slippageBps) : 100;

  if (!executable && recipient && !isAddress(recipient)) return invalidRecipient();
  if (taker !== null && !isAddress(taker)) return invalidTaker();

  const fee = await resolveFeeBps(taker);
  const { feeBps } = fee;
  const feeToken = resolveSwapFeeToken(chainIdParam, sellToken, buyToken);

  // -----------------------------------------------------------------------
  // WCHAN custom routing: compare 0x vs Uniswap V4.
  // The V4 fallback cannot direct tokens to a non-taker address.
  // -----------------------------------------------------------------------
  const wchanCheck = detectWchanSwap(chainIdParam, sellToken, buyToken);

  if (wchanCheck.isWchan && !recipient) {
    try {
      const [zeroXResult, wchanResult] = await Promise.allSettled([
        fetch0x(endpoint, chainIdParam, sellToken, buyToken, sellAmount, feeBps, feeToken, taker ?? undefined, slippageBps),
        fetchWchanQuote(wchanCheck.direction, sellAmount),
      ]);

      const zeroXRes =
        zeroXResult.status === "fulfilled" ? zeroXResult.value : null;
      const wchanQuote =
        wchanResult.status === "fulfilled" ? wchanResult.value : null;

      if (wchanResult.status === "rejected") {
        console.warn("[wchanRoute] Custom quote failed:", wchanResult.reason);
      }

      const best = await compareBestRoute(
        zeroXRes?.data ?? null,
        zeroXRes?.ok ?? false,
        wchanQuote,
        sellToken,
        buyToken,
        sellAmount,
        slippageBpsNum,
        taker ?? undefined,
        executable,
      );

      if (best) {
        return NextResponse.json({ ...best.data, ...appliedFee(fee, !FEE_RECIPIENT || best.source === "wchan-v4") });
      }

      // Both failed — return 0x error if we have it
      if (zeroXRes) {
        return NextResponse.json(zeroXRes.data, { status: 502 });
      }
      return NextResponse.json({ error: `Failed to fetch ${endpoint}` }, { status: 500 });
    } catch (error) {
      console.error(`WCHAN ${endpoint} routing error:`, error);
      return NextResponse.json(
        { error: `Failed to fetch ${endpoint}` },
        { status: 500 },
      );
    }
  }

  // -----------------------------------------------------------------------
  // Standard 0x-only flow
  // -----------------------------------------------------------------------
  try {
    const result = await fetch0x(
      endpoint,
      chainIdParam,
      sellToken,
      buyToken,
      sellAmount,
      feeBps,
      feeToken,
      taker ?? undefined,
      slippageBps,
      recipient,
    );

    if (!result.ok) {
      return NextResponse.json(result.data, { status: 502 });
    }

    return NextResponse.json({ ...result.data, ...appliedFee(fee, !FEE_RECIPIENT) });
  } catch (error) {
    console.error(`0x ${endpoint} API error:`, error);
    return NextResponse.json(
      { error: `Failed to fetch ${endpoint}` },
      { status: 500 },
    );
  }
}
