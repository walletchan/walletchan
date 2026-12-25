import { isHardwareAccountType } from "../hardware/accountCapabilities";
import { RefillReadPending, unavailableSimulation } from "./errors";
import { authorizeCross } from "./crossDapp";
import { simulateSequence } from "./sequence";
import { maximumGasCost, type GroupGas, canRefill as eligible, refillCoverage, groupValue, type GroupReview } from "@/constants/gasTank";
import { checkSplit } from "./groupExecution";
import { prepareGroup, validateGroup, type Group } from "./groupReview";
import { senderBusy, tankBusy } from "./refillJournal";
import { hasNativeSessionStorage } from "../session/storage";
import { formatUnits, getAddress } from "viem";
import { getStoredResolvedChainById } from "@/lib/chains";
import { refillBalance } from "../gas/reviewBalance";
import { fetchNativePrice, getGasClient } from "../gas/client";
import { getPendingTxRequestById, type PendingTxRequest } from "../requests/pendingTxStorage";
import { enforcePendingRequestAuthorizationAtConfirmation } from "../requests/pendingRequestLifecycle";
import { resolvePinnedAccount } from "../transactions/runtime";
import { readTankUsdc } from "./balance";
import { resolveTank, assertTank } from "./snapshot";
import { refillUnits, verifyRelayQuote, type RefillIntent } from "./relayPolicy";
import { baseGasCap, verifyBaseQuote } from "./baseQuote";
import { BASE } from "./policy";
import { relayQuote } from "./relay";
import { refillPermission, withQuoteSignal } from "./permissions";
import { withStorageLock, WALLET_SECRET_OPERATION_LOCK_KEY } from "../storageLock";
import { refillSize } from "./refillPreference";

export async function validateOriginal(p: PendingTxRequest, gas: GroupGas, nonce: number | undefined,
  refill: bigint, funded: boolean, group?:Group, reviewedRpc?: string) {
  await checkSplit(p);
  const pinned = await resolvePinnedAccount(p);
  const { tx } = p;
  const authorized = group?.review.kind === "crossDapp" ? await authorizeCross(group.review)
    : (await enforcePendingRequestAuthorizationAtConfirmation(group ? "batchTransaction" : "transaction", group?.batch ?? p)).authorized;
  if (!eligible(p) || !pinned.ok || pinned.account.type !== p.accountType || pinned.account.compromised ||
      (group && isHardwareAccountType(pinned.account.type)) ||
      getAddress(tx.from) !== getAddress(pinned.account.address) ||
      !authorized)
    throw Error("Request changed");
  const [chain, client] = await Promise.all([getStoredResolvedChainById(tx.chainId), getGasClient(tx.chainId)]);
  if (reviewedRpc && chain && chain.rpcUrl !== reviewedRpc) throw Error("Endpoint changed");
  const read = async <T>(request: Promise<T>) => {
    try { return await request; }
    catch (error) {
      if (!funded) throw error;
      throw new RefillReadPending("RPC read failed");
    }
  };
  if (!client || !chain || (chain.hidden && tx.chainId !== BASE) || chain.isCustom || await read(client.getChainId()) !== tx.chainId)
    throw Error("Network changed");
  const address = getAddress(tx.from);
  const [balance, current, block, code] = await Promise.all([
    read(client.getBalance({address})),
    read(client.getTransactionCount({address, blockTag: "pending"})),
    read(client.getBlock({ blockTag: "latest" })),
    group && validateGroup(group, chain.rpcUrl).then(async delegate => {
      if (!delegate) return;
      const bytecode = await read(client.getCode({address:delegate}));
      if (!bytecode || bytecode === "0x") throw Error("Delegate unavailable");
      return bytecode;
    }),
  ]);
  const transfer = BigInt(tx.value ?? "0x0");
  const value = group ? groupValue(group.batch.params.calls) : transfer;
  const limit = BigInt(gas.gasLimit), fee = BigInt(gas.maxFeePerGas), tip = BigInt(gas.maxPriorityFeePerGas);
  const sequential = group?.review.kind === "swap" && group.review.sequential === true;
  if (sequential !== !!gas.legs) throw Error("Gas plan changed");
  const maximum = maximumGasCost(gas);
  if (limit < 21000n || fee <= 0n || tip < 0n || fee < (block.baseFeePerGas ?? 0n) + tip)
    throw Error("Gas fee changed");
  if (nonce !== undefined && current !== nonce) {
    if (funded && current < nonce) throw new RefillReadPending("Nonce changed");
    throw Error("Nonce changed");
  }
  // After delivery the RPC may still return the pre-refill balance. Never
  // add a presumed credit to a live read or submit until it covers the fee.
  if (refillCoverage(balance,value,funded ? 0n : refill,gas,maximum)) {
    if (funded && value >= 0n) throw new RefillReadPending("Refill no longer applicable");
    throw Error(balance < value || value < 0n ? "Insufficient transfer balance" : "Refill no longer applicable");
  }
  if (gas.legs && group) await simulateSequence(client,group,gas.legs,block.baseFeePerGas ?? 0n);
  else await client.call({ account: address, to: getAddress(tx.to!), data: (tx.data || "0x") as `0x${string}`,
    value:transfer, gas: limit, maxFeePerGas: fee, maxPriorityFeePerGas: tip,
    ...(funded && !code ? {} : { stateOverride: [{address, code, ...(funded ? {} : {balance: balance + refill})}] }) }).catch(unavailableSimulation);
  return { client, account: pinned.account, balance, nonce: current, rpcUrl: chain.rpcUrl };
}

const scale = 10n ** 28n;

// Reserve the native transfer first. Round the shortfall up to cents,
// then ceil the exact-output native units so neither conversion underfunds.
export function sizeRefill(floor: string, price: number, balance: bigint, value: bigint, maximum: bigint) {
  if (value < 0n || balance < value) throw Error("Insufficient transfer balance");
  const scaled = BigInt(Math.round(price * 1e12));
  if (scaled <= 0n) throw Error("Price unavailable");
  const shortfall = maximum - (balance - value);
  const required = shortfall > 0n ? (shortfall * scaled + scale - 1n) / scale : 0n;
  const min = BigInt(floor.replace(".", ""));
  return refillOutput(required > min ? required : min, scaled);
}

function refillOutput(cents: bigint, scaled: bigint) {
  return {usd:String(cents/100n)+"."+String(cents%100n).padStart(2,"0"),
    wei:String((cents*scale + scaled - 1n)/scaled)};
}

async function resolveRequest(txId: string, review?: GroupReview) {
  if (!hasNativeSessionStorage() || !chrome.alarms) throw Error("Unavailable");
  const prepared = review && await prepareGroup(txId,review);
  const pending = prepared ? prepared.pending : await getPendingTxRequestById(txId);
  if (!pending || !eligible(pending)) throw Error("Unavailable");
  const recipient = getAddress(pending.tx.from);
  if (getAddress(pending.accountAddress!) !== recipient) throw Error("Sender changed");
  const permission = await refillPermission(pending.accountId!, recipient);
  return { txId, prepared, pending, recipient, permission };
}

async function prepare(request: Awaited<ReturnType<typeof resolveRequest>>, maximum: string, automatic: boolean) {
  const { txId, prepared, pending, recipient, permission } = request;
  const chainId = pending.tx.chainId;
  const [chain, client] = await Promise.all([getStoredResolvedChainById(chainId), getGasClient(chainId)]);
  if (!chain || (chain.hidden && chainId !== BASE) || chain.isCustom) throw Error("Network unavailable");
  if (!client) throw Error("Network changed");
  // Price the request's configured chain. validateOriginal checks the live
  // destination RPC before the refill is authorized and before broadcast.
  const tank = await resolveTank(pending.accountId!, undefined, permission);
  if (await senderBusy(recipient,chainId) || await tankBusy(tank.address)) throw Error("Refill pending");
  const [nativeBalance, price, floor, balance] = await Promise.all([
    refillBalance(client, chainId, recipient), fetchNativePrice(chainId), refillSize(tank),
    readTankUsdc(tank.address, () => assertTank(tank), { tank, kind: "quote" }),
  ]);
  if (!balance || (automatic && balance < refillUnits(floor))) throw Error("Empty tank");
  if (!price || !Number.isFinite(price) || price <= 0) throw Error("Price unavailable");
  if (typeof maximum !== "string" || !/^\d{1,78}$/.test(maximum)) throw Error("Refresh gas");
  const value = prepared ? groupValue(prepared.group.batch.params.calls) : BigInt(pending.tx.value ?? "0");
  const {usd,wei} = sizeRefill(floor,price,nativeBalance,value,BigInt(maximum));
  const gasCap = chainId === BASE ? baseGasCap : 0n;
  let intent: RefillIntent = { tank: tank.address, recipient, chainId, wei, usd };
  let raw: unknown;
  for (let attempt = 0; ; attempt++) {
    if (await tankBusy(tank.address)) throw Error("Refill pending");
    try {
      // Serialize the last permission check and dispatch against grant edits.
      // Release the lock immediately, without waiting for the HTTP response.
      const { response } = await withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
        if (await senderBusy(recipient,chainId)) throw Error("Refill pending");
        await assertTank(tank);
        if (Date.now() >= (prepared?.group.deadline ?? Infinity)) throw Error("Swap quote expired");
        return { response: withQuoteSignal(permission.revision, signal => relayQuote(intent, signal)) };
      });
      raw = await response;
      break;
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "Refill too small" || attempt >= 2) throw error;
      // Only enlarge the reviewed output. Keep the saved floor and verify the final fee below.
      const cents = refillUnits(intent.usd) / 10000n;
      const next = cents + (cents < 50n ? cents : 50n);
      const available = (balance - gasCap) / 10000n;
      if (available <= cents) throw Error("Refill balance too low");
      intent = { ...intent, ...refillOutput(next < available ? next : available, BigInt(Math.round(price * 1e12))) };
    }
  }
  const verified = chainId === BASE ? verifyBaseQuote(raw,intent) : verifyRelayQuote(raw, intent);
  await assertTank(tank);
  return { floor, maximum, refundCurrency:"refundCurrency" in verified ? verified.refundCurrency : undefined, validBefore:verified.validBefore, authorizationNonce:verified.permit.message.nonce, txId, group:prepared?.group, tank, raw, intent, pending, nativeBalance, balance, gasCap, amount:verified.amount + gasCap, fee:verified.fee, requestId:verified.requestId, expiresAt: Math.min(Date.now()+60000, verified.validBefore*1000-5000, prepared?.group.deadline ?? Infinity) };
}
export type RefillReview = Awaited<ReturnType<typeof prepare>>;
const reviews = new Map<string, RefillReview>();
const loading = new Map<string, Promise<RefillReview>>();

export async function quoteRefill(id: string, review?:GroupReview, maximum="0", automatic=false) {
  if (typeof id !== "string" || !id) return { success: false };
  const request = await resolveRequest(id, review);
  const key = JSON.stringify([id, review, maximum, automatic, request.permission]);
  let task = loading.get(key);
  if (!task) {
    task = prepare(request, maximum, automatic).finally(() => loading.delete(key));
    loading.set(key, task);
  }
  const q = await task.catch(error => {
    if (error instanceof Error && error.message === "Refill pending") return null;
    throw error;
  });
  if (!q) return {success:false,pending:true};
  const quoteId = crypto.randomUUID();
  for (const [key, review] of reviews) if (review.expiresAt <= Date.now()) reviews.delete(key);
  if (reviews.size >= 24) reviews.delete(reviews.keys().next().value!);
  reviews.set(quoteId,q);
  return { success: true, quoteId, tankName:q.tank.permission?.tankName, enlarged:q.floor !== q.intent.usd, maximum:q.maximum, expiresAt: q.expiresAt, usd: q.intent.usd,
    nativeBalance:q.nativeBalance.toString(), refillWei:q.intent.wei,
    baseGasCap: q.gasCap ? formatUnits(q.gasCap,6) : undefined, balance: formatUnits(q.balance,6), fee: formatUnits(q.fee,6), cost: formatUnits(q.amount,6) };
}

export function getGroupQuote(id:string, requestId:string) {
  const q = reviews.get(id);
  return q?.txId === requestId ? q.group : undefined;
}
export async function consumeRefill(id: string, pending: PendingTxRequest, group?:Group) {
  const q = reviews.get(id);
  reviews.delete(id);
  if (!q || JSON.stringify(q.group) !== JSON.stringify(group) || Date.now() >= q.expiresAt || JSON.stringify(q.pending) !== JSON.stringify(pending) ||
      q.balance < q.amount || await refillSize(q.tank) !== q.floor) throw Error("Refresh quote");
  await assertTank(q.tank);
  return q;
}
