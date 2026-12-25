import { refillDestination, validRefillAmount } from "@walletchan/shared/gasTank";
import { concatHex, encodeAbiParameters, getAddress, hashStruct, hashTypedData,
  padHex, parseAbiParameters, zeroAddress, type Address, type Hex } from "viem";
import { CANONICAL_USDC_BY_CHAIN_ID } from "../../constants/canonicalTokens";
import { orderTypes, proxyTypes, usdcTypes } from "./relayTypes";
import { BASE, USDC } from "./policy";

export const proxy = "0x5567954cd026cebfe486062cb75848e0f1c12e58";
const solver = "0xf70da97812cb96acdf810712aa562db8dfa3dbef";
export const router = "0x0729e2a4716d9f7dd17858d5d504426d228697f7";
const deposit = "0x4cd00e387622c35bddb9b4c962c136462338bc31";
const token = USDC.toLowerCase() as Address;

// Additional destination refund assets, scoped to Relay settlement only.
// Plasma: https://developers.circle.com/stablecoins/usdc-contract-addresses
// Elysium: https://stoadex.com/docs/contracts
const relayRefundUsdc = new Map<number, string>([
  [9745, "0x2d661c89d812261039af9764eceaaee884f5f67f"],
  [99901, "0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65"],
]);

export const destinationUsdc = (id:number) => CANONICAL_USDC_BY_CHAIN_ID.get(id) ?? relayRefundUsdc.get(id);
export const isHash = (s: unknown): s is Hex => typeof s === "string" && /^0x[0-9a-f]{64}$/i.test(s);
export type RefillIntent = { tank: Address; recipient: Address; chainId: number; wei: string; usd: string };
export function refillUnits(usd: string) {
  if (!/^(0|[1-9]\d{0,70})\.\d{2}$/.test(usd)) throw Error("Invalid refill amount");
  const units = BigInt(usd.replace(".", "")) * 10000n;
  if (units === 0n) throw Error("Invalid refill amount");
  return units;
}
function requireMatch(ok: unknown): asserts ok {
  if (!ok) throw Error("Unverified refill");
}

// Relay lowercases quote summaries but can preserve EIP-55 casing in the
// order and typed data. Only address fields get byte-wise comparison.
const addressFields = new Set([
  "from", "to", "target", "token", "recipient", "currency", "relayer", "solver",
  "refundTo", "nftRecipient", "spender", "verifyingContract", "depository",
]);

export function sameAddress(actual: unknown, expected: string) {
  return typeof actual === "string" && /^0x[0-9a-fA-F]{40}$/.test(expected) &&
    /^0x[0-9a-fA-F]{40}$/.test(actual) && actual.toLowerCase() === expected.toLowerCase();
}

// Match exact shapes, ignoring JSON object key order. Construct every signed
// field locally, including the nested depository calldata and refund legs.
export function equal(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true;
  if (!actual || !expected || typeof actual !== "object" || typeof expected !== "object" ||
      Array.isArray(actual) !== Array.isArray(expected)) return false;
  return Object.keys(actual).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, value]) => {
      if (!Object.prototype.hasOwnProperty.call(actual, key)) return false;
      const candidate = Reflect.get(actual, key);
      return addressFields.has(key) && typeof value === "string"
        ? sameAddress(candidate, value) : equal(candidate, value);
    });
}

export function verifyRelayQuote(raw: unknown, intent: RefillIntent, now = Date.now()) {
  // Only scalar candidates are extracted. The provider object is never signed.
  const q = raw as Record<string, any>;
  const tank = getAddress(intent.tank).toLowerCase() as Address;
  const recipient = getAddress(intent.recipient).toLowerCase() as Address;
  const { wei, usd, chainId } = intent;
  const destination = refillDestination(chainId);
  requireMatch(destination && tank !== recipient &&
    tank !== zeroAddress && recipient !== zeroAddress && validRefillAmount(chainId, wei));
  const { currencyIn: sell, currencyOut: buy, sender, recipient: receiver } = q.details;
  const amount = sell.amount;
  requireMatch(sameAddress(sender, tank) && sameAddress(receiver, recipient) && sell.currency.chainId === BASE &&
    sameAddress(sell.currency.address, token) && sell.currency.decimals === 6 && buy.currency.chainId === chainId &&
    buy.currency.address === zeroAddress && buy.currency.decimals === 18 && buy.amount === wei &&
    buy.minimumAmount === wei && typeof amount === "string" && /^[1-9]\d{0,77}$/.test(amount) && BigInt(amount) < (1n << 256n));
  const target = refillUnits(usd);
  const fee = BigInt(amount) - target;
  if (fee > 100000n) throw Error("Refill fee too high");
  const requestId = q.requestId;
  requireMatch(isHash(requestId) && Array.isArray(q.steps) && q.steps.length === 2);
  const [first, second] = q.steps;
  for (const [step, kind] of [[first,"multicall-authorization"],[second,"eip3009"]]) {
    requireMatch(step.kind === "signature" && step.id === "authorize" && step.status === "incomplete" &&
      step.data.sign.signatureKind === "eip712" && equal(step.data.post, {
        endpoint: "/execute/permits/v2", method: "POST", body: { kind, requestId, api: "swap" },
      }));
  }
  const v = q.protocol.v2;
  const { salt, output: { deadline } } = v.orderData;
  const { metadata, funding } = first.data.sign.value;
  const validBefore = funding[0].validBefore;
  requireMatch(isHash(salt) && typeof metadata === "string" && /^0x[0-9a-f]{64}00$/.test(metadata) &&
    Number.isSafeInteger(validBefore) && validBefore * 1000 > now + 5000 && validBefore * 1000 <= now + 660000 &&
    Number.isSafeInteger(deadline) && deadline >= validBefore && deadline <= validBefore + 7 * 86400);
  // Linea and Mantle use a different Relay v3.2 router. The Base refund
  // always belongs to the source deployment.
  const extraData = padHex(chainId === 5000 || chainId === 59144
    ? "0x6328ea02d28131e58b28e55c6258258a30d90e05" : router);
  // Relay can refund destination USDC even when the refill pays native gas.
  // Only accept the local registry's USDC for this chain or its native asset.
  const usdc = destinationUsdc(chainId);
  const refundCurrency = usdc && sameAddress(v.orderData.inputs?.[0]?.refunds?.[1]?.currency, usdc)
    ? usdc : zeroAddress;
  const order = { version: "v1", solverChainId: "base", solver, salt,
    inputs: [{ payment: { chainId: "base", currency: token, amount, weight: "1" },
      refunds: [{ chainId: "base", recipient: tank, currency: token, minimumAmount: "0", deadline, extraData: padHex(router) },
        { chainId: destination, recipient, currency: refundCurrency, minimumAmount: "0", deadline, extraData }] }],
    output: { chainId: destination, payments: [{recipient, currency: zeroAddress, minimumAmount: wei,
      expectedAmount: wei}], calls: [], deadline, extraData }, fees: [] };
  const orderId = hashStruct({ types: orderTypes, primaryType: "Order", data: order });
  requireMatch(v.hubType === "onchain" && equal(v.orderData,order) && v.orderId === orderId &&
    equal(v.paymentDetails,{ chainId: "base", depository: deposit, currency: token, amount }));
  const inner = concatHex(["0x5a1ee3ac", encodeAbiParameters(parseAbiParameters("address,address,bytes32"),
    [tank, token, orderId])]);
  const callData = concatHex(["0x73b7bb2f", encodeAbiParameters(
    parseAbiParameters("address[],address[],bytes[],uint256[]"), [[token],[deposit],[inner],[0n]])]);
  const auth = { from: tank, value: amount, validAfter: 0, validBefore };
  const multicall = {
    domain: { name: "RelayApprovalProxy", version: "3.1", chainId: BASE, verifyingContract: proxy },
    types: proxyTypes, primaryType: "MulticallAuthorization",
    message: { from: tank, relayer: solver, msgValue: "0", refundTo: solver, nftRecipient: solver,
      metadata, fundingIndex: 0, calls: [{target: router, allowFailure: false, value: "0", callData}],
      funding: [{token, ...auth}] },
  } as const;
  const permit = {
    domain: { name: "USD Coin", version: "2", chainId: BASE, verifyingContract: token },
    types: usdcTypes, primaryType: "ReceiveWithAuthorization",
    message: { ...auth, to: proxy, nonce: hashTypedData(multicall) },
  } as const;
  for (const [i, typed] of [multicall,permit].entries()) {
    const { message, ...rest } = typed;
    requireMatch(equal(q.steps[i].data.sign, { ...rest, signatureKind: "eip712", value: message }));
  }
  return { refundCurrency, requestId, multicall, permit, validBefore, fee, amount: BigInt(amount) };
}
