import { requireOrdinarySigner } from "../rescue/ordinarySigner";
import { expireUnsubmittedBunkerFees } from "./feeExpiry";
import { bunkerExecutionData } from "./transaction";
import { getTxById } from "../txHistoryStorage";
import { bunkerUserOperationReceipt } from "./feeSettlement";
import { getBunkerHistoryRotation } from "./historyRotation";
import { ensureBunkerDeploymentHistory } from "./deploymentPublication";
import { ensureBunkerHistory } from "./history";
import { cancelUnauthorizedBunkerRequests } from "./cancellation";
import { decodeEventLog, keccak256, parseAbi, type Hex, type PublicClient } from "viem";
import { broadcastBunkerBytes } from "./broadcast";
import { WALLET_SECRET_OPERATION_LOCK_KEY, withStorageLock } from "../storageLock";
import { captureBunkerAccess } from "./access";
import { getCachedVaultKey } from "../sessionCache";
import { BUNKER_CONFIRMATIONS, bunkerClient } from "./network";
import { bunkerPayer } from "./payer";
import { readBunkerLive, verifyBunkerOwner } from "./live";
import { readBunkerState, writeBunkerState, loadStoredBunkerStates } from "./stateRepository";
import { deriveBunkerOwner } from "./derivation";
import { withBunkerDraftSeed } from "./crypto";
import { bunkerEntry } from "./live";
import { authorizeBunkerOperation } from "./authorization";
import { flushBunkerRejections, publishBunkerRoutes } from "./publication";
import { outstanding, stateForAccount } from "./operations";
import { verifyBunkerDeployment } from "./deployment";
import { bunkerReconciliationPage } from "./reconciliationPage";

const EVENTS = parseAbi(["event ExecutionSuccess(bytes32 indexed txHash,uint256 payment)", "event AddedOwner(address indexed owner)", "event RemovedOwner(address indexed owner)"]);
export async function reconcileBunker(id: string, client: PublicClient) {
  const current = captureBunkerAccess(); current();
  await flushBunkerRejections(id, current);
  await cancelUnauthorizedBunkerRequests(id); current();
  return withStorageLock(`bunker:${id}`, () => withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
    const state = await readBunkerState(id, current()); if (!state || state.archived) return;
    await ensureBunkerDeploymentHistory(state);
    if (!state.activated) {
      if (state.plan.deploymentHash) await verifyBunkerDeployment(state, client, current);
      return;
    }
    for (const op of state.operations) await ensureBunkerHistory(state, op);
    const head = await client.getBlockNumber();
    const live = await readBunkerLive(state, client);
    let changed = await expireUnsubmittedBunkerFees(state, client, current, head);
    // Previously accepted evidence must stay canonical before another signature is prepared.
    for (const op of state.operations.filter((o) => o.receipt).slice(-10)) {
      const block = await client.getBlock({ blockNumber: BigInt(op.receipt!.block) });
      if (block.hash !== op.receipt!.blockHash) {
        state.exposureUnknown = true; op.state = "ambiguous";
        op.error = "Chain reorganization detected. Recovery required."; op.published = false; delete op.receipt; changed = true;
      }
    }
    const userOperationReceipts = new Map<string, NonNullable<Awaited<ReturnType<typeof bunkerUserOperationReceipt>>>>();
    const page = bunkerReconciliationPage(state.operations, state.ownerIndex, state.reconcileAfter);
    for (const op of page) {
      if (!outstanding(op) && op.state !== "reverted") continue;
      // Save only scheduling metadata before each attempt. If an RPC throws,
      // peers still progress, while partially verified settlements are retried.
      const checkpoint = await readBunkerState(id, current());
      if (!checkpoint) throw new Error("Bunker is unavailable");
      checkpoint.reconcileAfter = op.id; await writeBunkerState(checkpoint, current);
      state.reconcileAfter = op.id;
      let hash: Hex | undefined = op.outer?.hash;
      // Earlier builds discarded the outer hash after a revert. Recover the public
      // Activity hint, then verify the canonical receipt before upgrading its state.
      if (!hash && op.state === "signed" && op.error === "Execution reverted; owner unchanged. Review to retry or recover.") {
        const hint = (await getTxById(`bunker:${state.accountId}:${op.id}`))?.txHash as Hex | undefined;
        const transaction = hint ? await client.getTransaction({ hash: hint }).catch(() => null) : null;
        if (transaction?.to?.toLowerCase() === state.plan.address && op.review && op.signature &&
            transaction.input.toLowerCase() === bunkerExecutionData(op.review.transaction, op.signature).toLowerCase()) hash = hint;
      }
      const userOpResult = op.userOperationHash ? await bunkerUserOperationReceipt(state, op, client) : null;
      if (op.userOperationHash && !userOpResult) continue;
      if (userOpResult) userOperationReceipts.set(op.id, userOpResult);
      let receipt = userOpResult?.receipt ?? (hash ? await client.getTransactionReceipt({ hash }).catch(() => null) : null);
      if (userOpResult) hash = userOpResult.receipt.transactionHash;
      if (!op.userOperationHash && (!receipt || receipt.status !== "success")) {
        const from = BigInt(op.scanBlock ?? state.plan.fromBlock);
        const to = head < from + 9999n ? head : from + 9999n;
        if (from <= to) {
          const logs = await client.getLogs({ address: state.plan.address, event: EVENTS[0], fromBlock: from, toBlock: to });
          if (logs.length > 2000) throw new Error("Bunker receipt scan limit reached");
          const found = logs.find((l) => l.args.txHash?.toLowerCase() === op.review?.safeTxHash);
          if (found) { hash = found.transactionHash; receipt = await client.getTransactionReceipt({ hash }); }
          else if (to < head) { op.scanBlock = (to + 1n).toString(); changed = true; }
        }
      }
      if (!receipt || receipt.status !== "success" || userOpResult?.success === false) {
        if (receipt && (receipt.status === "reverted" || userOpResult?.success === false) && op.state !== "reverted") {
          if (head < receipt.blockNumber + BUNKER_CONFIRMATIONS - 1n) continue;
          const block = await client.getBlock({ blockNumber: receipt.blockNumber });
          if (block.hash !== receipt.blockHash) continue;
          op.state = "reverted"; op.error = "Last Tx reverted, Rotate owner"; op.published = false;
          op.receipt = { hash: receipt.transactionHash, block: receipt.blockNumber.toString(), blockHash: receipt.blockHash, timestamp: Number(block.timestamp) * 1000 };
          const next = getBunkerHistoryRotation(state.plan.address, op.review)?.newOwner.toLowerCase();
          // Publishing a successor address does not expose a signature from it.
          // Release this failed attempt's reservation, preserving other live reservations.
          if (next && !state.operations.some(other => other.id !== op.id && other.signature && other.state !== "reverted" &&
              other.state !== "invalidated" && getBunkerHistoryRotation(state.plan.address, other.review)?.newOwner.toLowerCase() === next))
            state.usedOwners = state.usedOwners.filter(owner => owner !== next);
          changed = true;
        }
        continue;
      }
      if (head < receipt.blockNumber + BUNKER_CONFIRMATIONS - 1n) continue;
      const canonical = await client.getBlock({ blockNumber: receipt.blockNumber });
      if (canonical.hash !== receipt.blockHash) continue;
      const logs = (userOpResult?.logs ?? receipt.logs).filter((l) => l.address.toLowerCase() === state.plan.address).flatMap((l) => {
        try { return [decodeEventLog({ abi: EVENTS, data: l.data, topics: l.topics })]; } catch { return []; }
      });
      const r = op.review!;
      const expected = await withBunkerDraftSeed(await bunkerEntry(id), current(), (seed) => ({
        old: deriveBunkerOwner(seed, state.chainId, r.ownerIndex), next: deriveBunkerOwner(seed, state.chainId, r.nextIndex),
      }));
      if ((!op.userOperationHash && !logs.some((l) => l.eventName === "ExecutionSuccess" && l.args.txHash.toLowerCase() === r.safeTxHash)) ||
          !logs.some((l) => l.eventName === "AddedOwner" && l.args.owner.toLowerCase() === expected.next) ||
          !logs.some((l) => l.eventName === "RemovedOwner" && l.args.owner.toLowerCase() === expected.old)) continue;
      op.state = "confirmed"; delete op.error;
      op.receipt = { hash: receipt.transactionHash, block: receipt.blockNumber.toString(), blockHash: receipt.blockHash, timestamp: Number(canonical.timestamp) * 1000 };
      const matchesCurrent = live.owners[0] === expected.next && BigInt(live.nonce) >= BigInt(r.nonce) + (op.userOperationHash ? 0n : 1n);
      if (matchesCurrent) { state.ownerIndex = r.nextIndex; state.nextIndex = r.nextIndex + 1; }
      else state.exposureUnknown = true;
      state.usedOwners = [...new Set([...state.usedOwners, expected.next])];
      if (op.kind === "recovery" && matchesCurrent) state.exposureUnknown = false;
      for (const other of state.operations) if (other.id !== op.id && outstanding(other) && other.review && other.review.nonce <= r.nonce) {
        other.state = "invalidated"; other.error = "Another same-nonce rotation executed";
      }
      changed = true;
    }
    if (changed) await writeBunkerState(state, current);
    for (const op of state.operations.filter(o => o.userOperationHash && o.receipt && ["confirmed", "reverted"].includes(o.state) && !o.published)) {
      const settled = userOperationReceipts.get(op.id);
      if (!settled) continue;
      await ensureBunkerHistory(state, op);
      const { updateTxInHistory } = await import("../txHistoryStorage");
      const used = settled.actualGasUsed || 1n;
      await updateTxInHistory(`bunker:${state.accountId}:${op.id}`, { gasData: {
        gasUsed: used.toString(), gasLimit: used.toString(), effectiveGasPrice: (settled.actualGasCost / used).toString(), l1Fee: (settled.actualGasCost % used).toString(),
      } });
      if (op.review?.feePayment?.userOperation.paymaster) {
        const { applyErc20FeeReceiptEnrichment } = await import("../forceInclusion/receiptAssetEnrichment");
        await applyErc20FeeReceiptEnrichment(`bunker:${state.accountId}:${op.id}`, settled.receipt.transactionHash, state.chainId, settled.receipt, op.review.feePayment.userOperation.paymaster);
      }
    }
    for (const op of state.operations.filter((o) => o.state === "invalidated" && !o.published)) {
      await ensureBunkerHistory(state, op);
      await publishBunkerRoutes(state, op, "rejected"); current(); op.published = true;
      await writeBunkerState(state, current);
    }
    for (const op of state.operations.filter((o) => o.state === "reverted" && !o.published)) {
      await publishBunkerRoutes(state, op, "reverted", await client.getTransactionReceipt({ hash: op.receipt!.hash })); current(); op.published = true;
      await writeBunkerState(state, current);
    }
    for (const op of state.operations.filter((o) => o.state === "confirmed" && !o.published)) {
      await publishBunkerRoutes(state, op, "confirmed", await client.getTransactionReceipt({ hash: op.receipt!.hash })); current(); op.published = true;
      await writeBunkerState(state, current);
    }
  }));
}
export async function retryBunkerOperation(accountId: string, operationId: string, client: PublicClient) {
  const current = captureBunkerAccess(); current(); const original = await stateForAccount(accountId);
  await reconcileBunker(original.id, client);
  return withStorageLock(`bunker:${original.id}`, () => withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
    const state = await stateForAccount(accountId); const op = state.operations.find((o) => o.id === operationId);
    if (!op || !outstanding(op) || !op.outer || keccak256(op.outer.raw) !== op.outer.hash) throw new Error("No exact transaction is available to retry");
    const { live } = await verifyBunkerOwner(state, current(), client, op.review!.nextIndex);
    if (live.configEpoch !== op.review!.configEpoch) throw new Error("Bunker authority changed");
    await bunkerPayer(op.outer.payerId, op.outer.payerAddress);
    await requireOrdinarySigner(op.outer.payerAddress, state.chainId);
    if (live.nonce !== String(op.review!.nonce)) throw new Error("Safe nonce changed. Reconcile instead of retrying.");
    const gate = await authorizeBunkerOperation(state, op); current(); gate();
    const result = await broadcastBunkerBytes(client, op.outer.raw);
    op.state = result.broadcastUncertain ? "ambiguous" : "pending"; await writeBunkerState(state, current);
    await publishBunkerRoutes(state, op, "submitted");
    await writeBunkerState(state, current);
  }));
}
export function startBunkerReconciliation() {
  let cursor = 0;
  const run = async () => {
    if (!getCachedVaultKey()) return;
    const states = await loadStoredBunkerStates();
    const page = Array.from({ length: Math.min(5, states.length) }, (_, i) => states[(cursor + i) % states.length]);
    cursor = states.length ? (cursor + page.length) % states.length : 0;
    for (const entry of page) {
      try { const state = await readBunkerState(entry.id); if (state) await reconcileBunker(entry.id, await bunkerClient(state.chainId)); } catch { /* Retry next alarm; preserve encrypted state. */ }
    }
  };
  chrome.alarms.create("walletchan-bunker-reconcile", { periodInMinutes: 0.5 }).catch(() => {});
  chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === "walletchan-bunker-reconcile") void run().catch(() => {}); });
  void run().catch(() => {});
}
