import { encodeFunctionData, erc20Abi, getAddress, isAddress, keccak256, type Hex } from "viem";
import { BUNGEE_NATIVE_TOKEN, type BungeeQuoteResponse } from "@walletchan/shared/bungee";
import type { BridgeQuoteParams } from "../../bridge/client";
import type { SwapQuoteParams, SwapQuoteResponse } from "../../swap/types";
import { RescueError } from "../../rescue/policy";
import type { SwapTxEntry } from "./types";

type QuoteRequest =
  | ({ type: "fetchBridgeQuote" } & BridgeQuoteParams)
  | ({ type: "fetchSwapQuote" } & SwapQuoteParams);
type Pin = {
  source: string;
  chainId: number;
  output: NonNullable<SwapTxEntry["rescueOutput"]>;
  expires: number;
  hash: Hex;
  bridgeId?: string;
  approval?: Hex;
};
const pins = new Map<string, Pin>();
const invalid = () => new RescueError("The route changed or is unsupported for rescue. Refresh the quote.");
const same = (a: string, b: string) => isAddress(a) && isAddress(b) && a.toLowerCase() === b.toLowerCase();

function fingerprint(tx: { to?: string | null; data?: string; value?: string }): Hex {
  if (!tx.to || !isAddress(tx.to) || !tx.data || !/^0x(?:[a-f0-9]{2}){4,65536}$/i.test(tx.data)) throw invalid();
  const value = BigInt(tx.value ?? "0");
  if (value < 0n || value >= 1n << 256n) throw invalid();
  return keccak256((tx.to + value.toString(16).padStart(64, "0") + tx.data.slice(2)) as Hex);
}

/** Pin only firm rescue quotes from our bounded API transport. Never trust a renderer's route label. */
export function pinRescueQuote(request: QuoteRequest, data: SwapQuoteResponse | BungeeQuoteResponse) {
  const bridge = request.type === "fetchBridgeQuote";
  const source = bridge ? request.userAddress : request.taker;
  const recipient = bridge ? request.receiverAddress : request.recipient;
  const chainId = bridge ? request.originChainId : request.chainId;
  const targetId = bridge ? request.destinationChainId : chainId;
  const sell = bridge ? request.inputToken : request.sellToken;
  const buy = bridge ? request.outputToken : request.buyToken;
  const amount = bridge ? request.inputAmount : request.sellAmount;
  if (
    !recipient ||
    !isAddress(recipient) ||
    !isAddress(source) ||
    same(source, recipient) ||
    !isAddress(sell) ||
    !isAddress(buy) ||
    !Number.isSafeInteger(targetId) ||
    targetId <= 0 ||
    !/^[1-9]\d{0,77}$/.test(amount) ||
    BigInt(amount) >= 1n << 256n
  )
    throw invalid();

  let expires = Date.now() + 90_000;
  let tx, minimum, bridgeId, spender;
  let allowance = amount;
  if (bridge) {
    const result = (data as BungeeQuoteResponse).result;
    const route = result?.manualRoutes?.[0];
    tx = route?.txData;
    bridgeId = route?.quoteId;
    const token = route?.output?.token;
    // Socket settles asynchronously. Only accept the pinned route for the requested
    // destination, with an explicit receiver present in the source transaction.
    if (
      !route ||
      !bridgeId ||
      !tx ||
      tx.chainId !== chainId ||
      chainId === targetId ||
      !token ||
      !same(token.address, buy) ||
      (token.chainId && token.chainId !== targetId) ||
      !tx.data.toLowerCase().includes(recipient.slice(2).toLowerCase())
    )
      throw invalid();
    const deadline = route.quoteExpiry ?? route.expiresAt ?? result?.quoteExpiry;
    if (deadline !== undefined) expires = Math.min(expires, deadline < 1e12 ? deadline * 1000 : deadline);
    const approval = route.approvalData;
    if (approval) {
      if (
        !same(approval.tokenAddress, sell) ||
        (approval.userAddress && !same(approval.userAddress, source)) ||
        BigInt(approval.amount) > BigInt(amount)
      )
        throw invalid();
      spender = approval.spenderAddress;
      allowance = approval.amount;
    }
    minimum = route.output.minAmountOut;
  } else {
    const quote = data as SwapQuoteResponse;
    if (quote.reviewExpiresAt !== undefined) {
      if (!Number.isSafeInteger(quote.reviewExpiresAt)) throw invalid();
      expires = Math.min(expires, quote.reviewExpiresAt);
    }
    tx = quote.transaction;
    if (
      !tx ||
      !same(quote.sellToken, sell) ||
      !same(quote.buyToken, buy) ||
      quote.sellAmount !== amount ||
      quote.issues?.permit2Approval ||
      quote.liquidityAvailable === false
    )
      throw invalid();
    minimum = quote.minBuyAmount;
    spender = quote.issues?.allowance?.spender;
  }
  if (
    !minimum ||
    !/^[1-9]\d{0,77}$/.test(minimum) ||
    BigInt(minimum) >= 1n << 256n ||
    !Number.isSafeInteger(expires) ||
    expires <= Date.now()
  )
    throw invalid();
  const principal = same(sell, BUNGEE_NATIVE_TOKEN) ? BigInt(amount) : 0n;
  const value = BigInt(tx.value ?? "0");
  if (value < principal || (!bridge && value !== principal)) throw invalid();
  const quoteKey = crypto.randomUUID();
  const pin: Pin = {
    source,
    chainId,
    bridgeId,
    hash: fingerprint(tx),
    expires,
    output: { recipient: getAddress(recipient), chainId: targetId, token: getAddress(buy), minimum, quoteKey },
  };
  if (spender && !same(sell, BUNGEE_NATIVE_TOKEN)) {
    pin.approval = fingerprint({
      to: sell,
      data: encodeFunctionData({
        abi: erc20Abi,
        functionName: "approve",
        args: [getAddress(spender), BigInt(allowance)],
      }),
    });
  }
  for (const [key, item] of pins) if (item.expires <= Date.now() || pins.size >= 64) pins.delete(key);
  pins.set(quoteKey, pin);
  return { ...data, rescueOutput: { ...pin.output }, reviewExpiresAt: expires };
}

/** One optional exact approval, then one pinned swap or bridge per input. */
export function checkPinnedRoutes(entries: SwapTxEntry[]) {
  const seen = new Set<string>();
  let approval: Hex | undefined;
  for (const entry of entries) {
    const output = entry.rescueOutput;
    if (!output && !approval && entry.functionName === "approve" && !entry.swapMeta && !entry.bridge) {
      approval = fingerprint(entry.tx);
      continue;
    }
    const key = output?.quoteKey;
    const pin = key && pins.get(key);
    if (
      !pin ||
      !output ||
      !key ||
      seen.has(key) ||
      !entry.swapMeta ||
      !entry.reviewExpiresAt ||
      entry.reviewExpiresAt > pin.expires ||
      pin.chainId !== entry.tx.chainId ||
      !same(entry.tx.from, pin.source) ||
      pin.hash !== fingerprint(entry.tx) ||
      (approval && approval !== pin.approval) ||
      output.chainId !== pin.output.chainId ||
      output.recipient !== pin.output.recipient ||
      output.minimum !== pin.output.minimum ||
      output.token !== pin.output.token ||
      !!entry.bridge !== !!pin.bridgeId ||
      entry.bridge?.requestHash !== pin.bridgeId ||
      (entry.bridge &&
        (entry.bridge.destinationChainId !== output.chainId ||
          entry.bridge.sourceChainId !== pin.chainId ||
          !same(entry.bridge.receiverAddress ?? "", output.recipient)))
    )
      throw invalid();
    seen.add(key);
    approval = undefined;
  }
  if (approval || !seen.size) throw invalid();
}
