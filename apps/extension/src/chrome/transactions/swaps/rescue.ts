import { createPublicClient, getAddress, isAddress, zeroAddress, type Address, type Hex } from "viem";
import { BUNGEE_NATIVE_TOKEN } from "@walletchan/shared/bungee";
import { secureHttpTransport } from "../../network/rpcClient";
import { allowsImpersonatedTransactions } from "../../network/impersonatedRpcPolicy";
import { getAccounts } from "../../accounts/repository";
import { sponsoredHistoryMeta } from "../../rescue/history";
import { local, RescueError } from "../../rescue/policy";
import { transfer, type Holding } from "../../rescue/envelope";
import type { Account } from "../../types";
import type { SwapTxEntry } from "./types";
import { groupHistoryMetadata } from "./historyMetadata";
import { encodeBatchCalls, omitOuterValueForEip7702 } from "../../batch/batchTxEncoding";
import { reviewedBatchCalls, swapReviewGuard } from "./review";
import { checkPinnedRoutes } from "./rescueQuotes";

const invalid = () => new RescueError("Review the route, destination and account again.");
const isNative = (token: string) => token.toLowerCase() === BUNGEE_NATIVE_TOKEN;

function checkTransfer({ tx, rescueOutput: out, bridge, swapMeta, origin }: SwapTxEntry) {
  if (!out || out.quoteKey || bridge || swapMeta || !origin.startsWith("Send ") || out.chainId !== tx.chainId)
    throw invalid();
  const native = isNative(out.token);
  const expected = transfer(getAddress(tx.from), getAddress(out.recipient), {
    kind: native ? "native" : "erc20",
    token: native ? zeroAddress : getAddress(out.token),
    id: "0",
    amount: out.minimum,
  });
  if (
    !tx.to ||
    getAddress(tx.to) !== expected.to ||
    tx.data !== expected.data ||
    BigInt(tx.value ?? "0") !== expected.value
  )
    throw invalid();
}

export async function validateRescueSwap(
  entries: SwapTxEntry[],
  source: Account,
  chainId: number,
  phase: "review" | "guard" | "sign" | "send" = "review",
) {
  if (
    !local(source) ||
    !source.compromised ||
    !Array.isArray(entries) ||
    !entries.length ||
    entries.length > 20
  )
    throw invalid();
  swapReviewGuard(entries)();
  if (entries.some(({ tx }) => tx.chainId !== chainId || getAddress(tx.from) !== getAddress(source.address)))
    throw invalid();
  const outputs = entries.flatMap((entry) => entry.rescueOutput ?? []);
  const first = outputs[0];
  if (
    !first ||
    outputs.length > 10 ||
    !isAddress(first.recipient) ||
    BigInt(first.recipient) <= 0xffffn ||
    getAddress(first.recipient) === getAddress(source.address) ||
    outputs.some(
      (out) =>
        out.recipient !== first.recipient ||
        out.chainId !== first.chainId ||
        !isAddress(out.token) ||
        out.token === zeroAddress ||
        !/^[1-9]\d{0,77}$/.test(out.minimum) ||
        BigInt(out.minimum) >= 1n << 256n,
    )
  )
    throw invalid();
  if (first.quoteKey) checkPinnedRoutes(entries);
  else entries.forEach(checkTransfer);
  if (
    (await getAccounts()).some(
      (a) => a.compromised && a.address.toLowerCase() === first.recipient.toLowerCase(),
    )
  )
    throw new RescueError("Choose a recipient that isn’t marked as compromised.");
  // Repeat the remote check at review, signing and dispatch. Intermediate
  // guards still check the live account, pinned route and expiry locally.
  if (first.chainId !== chainId && phase !== "guard") {
    // A recipient can have different code on the destination chain.
    const { getStoredResolvedChainById } = await import("@/lib/chains");
    const network = await getStoredResolvedChainById(first.chainId);
    if (
      !network ||
      network.isCustom ||
      network.hidden ||
      !network.rpcUrl ||
      (await allowsImpersonatedTransactions(first.chainId, network.rpcUrl))
    )
      throw new RescueError("Choose an enabled destination with a non-developer RPC.");
    const client = createPublicClient({
      transport: secureHttpTransport(network.rpcUrl, { timeout: 9000, retryCount: 0 }),
    });
    const [destination, code] = await Promise.all([
      client.getChainId(),
      client.getCode({ address: getAddress(first.recipient) }),
    ]);
    if (destination !== first.chainId)
      throw new RescueError("RPC chain mismatch on the destination network.");
    return code ?? "0x";
  }
}

/** Combine equal-token minima. A cross-chain receipt cannot be enforced on the source network. */
export function rescueSwapReceipts(entries: SwapTxEntry[], chainId: number) {
  const assets = new Map<Address, Holding>();
  let recipient: Address | undefined;
  for (const { rescueOutput: out } of entries) {
    if (!out || out.chainId !== chainId) continue;
    recipient = getAddress(out.recipient);
    const native = isNative(out.token);
    const token = native ? zeroAddress : getAddress(out.token);
    const amount = BigInt(assets.get(token)?.amount ?? "0") + BigInt(out.minimum);
    if (amount >= 1n << 256n) throw invalid();
    assets.set(token, { token, kind: native ? "native" : "erc20", id: "0", amount: String(amount) });
  }
  return recipient ? { recipient, assets: [...assets.values()] } : undefined;
}

export async function recordRescueSwap(entries: SwapTxEntry[], source: Account, payer: Address, hash: Hex, accepted = true) {
  const { getStoredResolvedChainById } = await import("@/lib/chains");
  const { addTxToHistoryIfAbsent } = await import("../../txHistoryStorage");
  const { startReceiptPolling } = await import("../../forceInclusion/receiptPoller");
  const batch = omitOuterValueForEip7702(
    encodeBatchCalls(reviewedBatchCalls(entries), getAddress(source.address)),
  );
  const { origin, favicon, ...historyMeta } = groupHistoryMetadata(entries);
  const chainId = entries[0].tx.chainId;
  const chain = await getStoredResolvedChainById(chainId);
  const id = crypto.randomUUID();
  await addTxToHistoryIfAbsent({
    id,
    chainId,
    chainName: chain?.name ?? "Chain " + chainId,
    status: "pending",
    txHash: hash,
    accountId: source.id,
    accountType: source.type === "seedPhrase" ? "seedPhrase" : "privateKey",
    tx: { ...batch, chainId, from: source.address },
    broadcastUncertain: !accepted,
    sponsoredMeta: sponsoredHistoryMeta(payer, batch.data),
    origin: origin ?? "Rescue",
    favicon: favicon ?? null,
    createdAt: Date.now(),
    ...historyMeta,
    functionName: "Sponsored rescue",
  });
  startReceiptPolling(id, hash, chainId);
  return [id];
}
