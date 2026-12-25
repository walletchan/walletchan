// Run via pnpm --dir apps/extension exec tsx so the extension's path aliases resolve.
import { readFileSync } from "node:fs";
import { refillDestination } from "../../../../packages/shared/src/gasTank";
import { sizeRefill } from "../../../../apps/extension/src/chrome/gasTank/refillReview";
import { verifyBaseQuote } from "../../../../apps/extension/src/chrome/gasTank/baseQuote";
import { verifyRelayQuote } from "../../../../apps/extension/src/chrome/gasTank/relayPolicy";

async function quote() {
  const [id, price, port = "3030"] = process.argv.slice(2);
  const chainId = Number(id);
  if (!Number.isSafeInteger(chainId) || chainId <= 0 ||
      !Number.isFinite(Number(price)) || Number(price) <= 0 ||
      !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw Error("Usage: check_gas_tank.ts <chain-id> <native-price-usd> [local-port] or --replay <capture.json>");
  }
  if (chainId !== 8453 && !refillDestination(chainId)) {
    throw Error("Destination absent from packages/shared/src/gasTank.ts. Check Relay discovery before testing a candidate mapping.");
  }
  const intent = {
    tank: "0xa7be5d390c714637AF25C0b1A819bBc0384f1D29",
    recipient: "0x74Ec2c8A6094bD732f5Ae413fd804B7558c329bE",
    chainId, ...sizeRefill("0.50", Number(price), 0n, 0n, 1n),
  } as const;
  const response = await fetch(`http://127.0.0.1:${port}/api/gas-tank/quote`, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ user: intent.tank, recipient: intent.recipient,
      destinationChainId: chainId, amount: intent.wei }),
  });
  if (!response.ok) throw Error(`Quote unavailable (HTTP ${response.status}). Validation did not run.`);
  return { intent, q: await response.json(), now: Date.now() };
}

async function main() {
  const replay = process.argv[2] === "--replay";
  const { intent, q, now } = replay
    ? JSON.parse(readFileSync(process.argv[3], "utf8")) : await quote();
  if (!Number.isSafeInteger(now)) throw Error("Missing capture time in milliseconds");
  const order = q.protocol?.v2?.orderData;
  const refund = order?.inputs?.[0]?.refunds?.[1];
  console.log(JSON.stringify({
    mode: replay ? "offline replay" : "live quote", chainId: intent.chainId,
    requestedUsd: intent.usd, outputUsd: q.details?.currencyOut?.amountUsd,
    expectedSettlement: refillDestination(intent.chainId), settlement: order?.output?.chainId,
    refundChain: refund?.chainId, refundCurrency: refund?.currency,
    outputRouter: order?.output?.extraData, refundRouter: refund?.extraData,
  }));
  const verify = intent.chainId === 8453 ? verifyBaseQuote : verifyRelayQuote;
  verify(q, intent, now);
  console.log("Quote validation passed");
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
