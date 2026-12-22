import { getAddress, type Address, type Hex } from "viem";
import { displayGrantOrigin } from "@/lib/erc7715PermissionDisplay";
import type { Account } from "../types";
import {
  getPendingTxRequestById,
  removePendingTxRequest,
  type PendingTxRequest,
} from "../requests/pendingTxStorage";
import { getPendingBatchTxRequestById, removePendingBatchTxRequest } from "../requests/pendingBatchTxStorage";
import { validatePendingRequestAuthorization } from "../requests/pendingRequestLifecycle";
import { runPendingRequestResolution } from "../requests/pendingRequestResolution";
import { BUNDLE_STATUS, type PendingBatchTxRequest } from "../erc5792Types";
import { updateBundleStatus } from "../batch/bundleStatusStorage";
import { trackAtomicBundleCompletion } from "../batch/batchCompletionTracking";
import { encodeBatchCalls, omitOuterValueForEip7702 } from "../batch/batchTxEncoding";
import { startReceiptPolling } from "../forceInclusion/receiptPoller";
import type { SponsoredHistoryMeta } from "../history/types";
import { attachClearSignedMetaToHistory } from "../clearSignedMetaSnapshot";
import { rescueHistoryMeta, sponsoredHistoryMeta } from "./history";
import { addTxToHistory } from "../txHistoryStorage";
import { writeResultToStorage } from "../transactions/runtime";
import { swapReviewGuard } from "../transactions/swaps/review";
import { RescueError } from "./policy";
import { checkedCalls, checkedMinimums, transferReceipt } from "./callPolicy";
import { transfer, type Call, type Holding } from "./envelope";
import { requestTarget, type RequestTarget, type SponsorSelection, type SponsoredTarget } from "./sponsoredTypes";
import { contracts } from "./contracts";
import { getErc7715PermissionGrantById } from "../erc7715/grantStorage";
import { encodeDisableErc7710Delegation } from "../erc7715/delegationSigning";

type Pending = PendingTxRequest | PendingBatchTxRequest;
export type SponsoredPlan = {
  target: SponsoredTarget;
  calls: Call[];
  recipient: Address;
  minimums: Holding[];
  bridgeRecipientCode?: Hex;
  deadline: number;
  forward: boolean;
  authorize: (phase?: "guard" | "sign" | "send") => Promise<void>;
  complete: (hash: Hex, accepted: boolean) => Promise<string[]>;
};

// Never accept a general call to the manager. Rebuild this single internal
// operation from the live grant at review and each authorization boundary.
async function permissionRevoke(request: PendingTxRequest, source: Account, chainId: number): Promise<Call> {
  const { tx, erc7715PermissionRevokeMeta: meta } = request;
  const manager = contracts.DelegationManager;
  const owner = source.address.toLowerCase();
  if (
    request.trustedInternal !== true ||
    request.origin !== "WalletChan" ||
    request.walletConnect ||
    request.requestChainId !== undefined ||
    request.tabId !== undefined ||
    request.frameId !== undefined ||
    request.senderOrigin !== undefined ||
    !request.id.startsWith(`revokeErc7715:${source.id}:${chainId}:`) ||
    !meta?.grantId ||
    (source.type !== "privateKey" && source.type !== "seedPhrase") ||
    tx.from?.toLowerCase() !== owner ||
    tx.to?.toLowerCase() !== manager.toLowerCase() ||
    tx.value !== "0x0" ||
    !tx.data ||
    tx.data.length > 196608
  )
    throw new RescueError("Invalid permission revocation request.");
  const grant = await getErc7715PermissionGrantById(meta.grantId);
  if (
    !grant ||
    grant.status !== "active" ||
    grant.revokedAt !== undefined ||
    (grant.expiresAt !== null &&
      (!Number.isSafeInteger(grant.expiresAt) || grant.expiresAt <= Date.now() / 1000)) ||
    grant.accountId !== source.id ||
    grant.accountType !== source.type ||
    grant.accountAddress.toLowerCase() !== owner ||
    grant.request.from.toLowerCase() !== owner ||
    grant.delegation.delegator.toLowerCase() !== owner ||
    grant.typedData.message.delegator.toLowerCase() !== owner ||
    grant.chainId !== chainId ||
    grant.typedData.domain.chainId !== chainId ||
    Number(grant.request.chainId) !== chainId ||
    meta.origin !== displayGrantOrigin(grant) ||
    meta.permissionType !== grant.permissionType ||
    meta.delegate?.toLowerCase() !== grant.delegation.delegate.toLowerCase() ||
    grant.response.delegationManager.toLowerCase() !== manager.toLowerCase() ||
    grant.typedData.domain.verifyingContract.toLowerCase() !== manager.toLowerCase()
  )
    throw new RescueError("Permission changed or is no longer active.");
  const data = encodeDisableErc7710Delegation(grant.delegation);
  if (tx.data !== data) throw new RescueError("Permission revocation data changed.");
  return { to: manager, value: 0n, data };
}

async function pendingFor(target: RequestTarget, source: Account, chainId: number) {
  const request =
    target.kind === "transaction"
      ? await getPendingTxRequestById(target.id)
      : await getPendingBatchTxRequestById(target.id);
  if (
    !request ||
    request.id !== target.id ||
    request.accountId !== source.id ||
    request.accountAddress?.toLowerCase() !== source.address.toLowerCase() ||
    request.accountType !== source.type ||
    requestTarget(request).fingerprint !== target.fingerprint
  )
    throw new RescueError("Request changed or is no longer pending. Reopen the request.");
  const matches = (s?: string) => !s || s.toLowerCase() === source.address.toLowerCase();
  if ("tx" in request) {
    if (
      target.kind !== "transaction" ||
      "params" in request ||
      request.tx.chainId !== chainId ||
      !matches(request.tx.from) ||
      request.tx.nonce !== undefined ||
      request.privacyShieldMeta ||
      request.privacyRagequitMeta ||
      request.privacyUnshieldMeta ||
      request.replacement ||
      request.parentBundleId ||
      request.delegation7702Meta
    )
      throw new RescueError("This special transaction cannot be sponsored. Review the original unsplit request.");
  } else if (
    request.chainId !== chainId ||
    Number(request.params.chainId) !== chainId ||
    !matches(request.params.from) ||
    request.privacyRagequitMeta ||
    request.intakeStatus
  )
    throw new RescueError("This batch is not eligible for sponsored execution.");
  const auth = await validatePendingRequestAuthorization(target.kind, request);
  if (!auth.authorized) throw new RescueError("The original request is no longer authorized.");
  const revoke =
    "tx" in request && request.erc7715PermissionRevokeMeta
      ? await permissionRevoke(request, source, chainId)
      : undefined;
  return { request, revoke };
}

async function completePending(
  request: Pending, hash: Hex, accepted: boolean, payer: Address,
  forwarding?: SponsoredHistoryMeta["forwarding"], functionName?: string,
): Promise<string[]> {
  const { id, origin, favicon, timestamp: createdAt, chainName, accountId, accountAddress } = request;
  const batch = "params" in request;
  const chainId = batch ? request.chainId : request.tx.chainId;
  const from = accountAddress!;
  const tx = batch
    ? { ...omitOuterValueForEip7702(encodeBatchCalls(request.params.calls, from)), from, chainId }
    : request.tx;
  // Never convert an ambiguous relay response into a rejection inviting replay.
  // Each effect is independent so a history write can't strand a provider call.
  await Promise.allSettled([
    batch ? removePendingBatchTxRequest(id) : removePendingTxRequest(id),
    writeResultToStorage((batch ? "batchTxResult:" : "txResult:") + id, { success: true, txHash: hash }),
    addTxToHistory({
      id,
      status: "pending",
      tx,
      origin,
      favicon,
      createdAt,
      chainName,
      chainId,
      accountId,
      accountType: request.accountType,
      erc7715PermissionRevokeMeta: batch ? undefined : request.erc7715PermissionRevokeMeta,
      txHash: hash,
      broadcastUncertain: !accepted,
      sponsoredMeta: sponsoredHistoryMeta(payer, tx.data, forwarding),
      functionName: batch
        ? (forwarding ? "Batch" : "Sponsored batch") + " (" + request.params.calls.length + ")"
        : request.erc7715PermissionRevokeMeta
          ? "Revoke permission"
          : forwarding && typeof functionName === "string" && !functionName.startsWith("guessed_") &&
            /^[a-zA-Z_][a-zA-Z0-9_]{0,79}$/.test(functionName)
            ? functionName : forwarding ? "Contract interaction" : "Sponsored transaction",
    }),
    ...(batch ? [updateBundleStatus(id, { status: BUNDLE_STATUS.PENDING, txHash: hash })] : []),
  ]);
  if (forwarding && !batch) void attachClearSignedMetaToHistory(id, { ...tx, to: tx.to ?? undefined }, chainId);
  startReceiptPolling(id, hash, chainId);
  if (batch) void trackAtomicBundleCompletion(id, hash, request).catch(() => {});
  return [id];
}

export async function sponsoredPlan(
  input: SponsorSelection,
  source: Account,
  payer: Address,
): Promise<SponsoredPlan> {
  const chainId = input.chainId ?? 1;
  const from = getAddress(source.address);
  const target = input.target;
  let calls: Call[];
  let forwarding: SponsoredHistoryMeta["forwarding"];
  let output: { recipient: Address; assets: Holding[] } | undefined;
  let bridgeRecipientCode: Hex | undefined;
  let deadline = Infinity;
  let authorize: SponsoredPlan["authorize"];
  let complete: SponsoredPlan["complete"];
  if (target.kind === "swap") {
    const { validateRescueSwap, rescueSwapReceipts, recordRescueSwap } = await import(
      "../transactions/swaps/rescue"
    );
    const entries = target.entries;
    if (input.forward || !Array.isArray(entries) || entries.length > 32 || !entries.length)
      throw new RescueError("Invalid swap plan.");
    calls = checkedCalls(
      entries.map((e) => e.tx),
      from,
      payer,
    );
    const checkDeadline = swapReviewGuard(entries);
    bridgeRecipientCode = await validateRescueSwap(entries, source, chainId);
    checkDeadline();
    authorize = async (phase = "guard") => {
      checkDeadline();
      const current = await validateRescueSwap(entries, source, chainId, phase);
      if (phase !== "guard" && current !== bridgeRecipientCode)
        throw new RescueError("Recipient code changed on the destination network. Review again.");
      checkDeadline();
    };
    deadline = Math.min(...entries.map((e) => e.reviewExpiresAt ?? Infinity));
    output = rescueSwapReceipts(entries, chainId);
    complete = (hash, accepted) => recordRescueSwap(entries, source, payer, hash, accepted);
  } else {
    if (target.kind !== "transaction" && target.kind !== "batchTransaction")
      throw new RescueError("Unknown request family.");
    const { request: pending, revoke } = await pendingFor(target, source, chainId);
    calls = revoke ? [revoke] : checkedCalls("tx" in pending ? [pending.tx] : pending.params.calls, from, payer);
    authorize = async () => {
      await pendingFor(target, source, chainId);
    };
    complete = (hash, accepted) => completePending(pending, hash, accepted, payer, forwarding, input.functionName);
    if (input.forward) {
      if (pending.trustedInternal) throw new RescueError("Only external calls can append a claim transfer.");
      output = { recipient: getAddress(input.forward.recipient), assets: input.forward.assets };
    } else if (calls.length === 1) output = transferReceipt(calls[0]);
  }
  const recipient = output ? getAddress(output.recipient) : payer;
  const minimums = output
    ? checkedMinimums(output.assets, [from, payer, recipient, ...Object.values(contracts)])
    : [];
  if (input.forward) {
    const { assets } = rescueHistoryMeta({ payer, recipient, assets: minimums }, input.forward.assets);
    forwarding = { recipient, assets };
    for (const asset of minimums) calls.push(transfer(from, recipient, asset));
  }
  return {
    calls,
    recipient,
    minimums,
    bridgeRecipientCode,
    target,
    deadline,
    forward: !!input.forward,
    authorize,
    complete,
  };
}

export async function claimRequest<T>(target: SponsoredTarget | undefined, run: () => Promise<T>): Promise<T> {
  if (!target || target.kind === "swap") return run();
  const settled = await runPendingRequestResolution<{ value: T } | { error: unknown }>({
    family: target.kind,
    requestId: target.id,
    action: "confirm",
    resolve: async () => {
      try {
        return { value: await run() };
      } catch (error) {
        return { error };
      }
    },
    conflictResult: () => ({ error: new RescueError("Request is already being handled.") }),
  });
  if ("error" in settled) throw settled.error;
  return settled.value;
}
