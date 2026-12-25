import { getAccounts } from "../accountStorage";
import type { Account } from "../types";
import { withStorageLock } from "../storageLock";
import { getSafeAccountRecords, importVerifiedSafeAccount } from "./accountRepository";
import { getLinkedSafeOwners, withDerivedSafeCapability } from "./capabilities";
import {
  reconcilePendingSafeExecutions,
  reconcileSafeExecution,
  SAFE_EXECUTION_RECONCILIATION_ALARM,
  startSafeExecutionReconciliation,
} from "./execution";
import {
  createSafeProposal,
  getSafeProposal,
  getSafeProposals,
  recoverInterruptedSafeProposalEffects,
  updateSafeProposal,
} from "./proposalRepository";
import { fetchSafePendingTransactions } from "./serviceClient";
import { validateServiceTransaction } from "./serviceValidation";
import type { SafeAccountRecord, SafeProposalRecord } from "./types";
import { verifySafeOnchainState } from "./onchainState";
import { claimSafeNotification } from "./notifications";
import { mergeSafeServiceProposal } from "./serviceMerge";
import { hasUnresolvedSafeExecution } from "./executionPolicy";
import { reconcileSafeProposalNonceQueue } from "./proposalNonceReconciliation";
import { replayCancelledSafeProposalRoutes } from "./proposalLifecycle";
import { getSafeProposalNoncePosition } from "./proposalNonce";
import { isPendingSafeProposal } from "./proposalStatus";

const STORAGE_KEY = "safeSyncState";
const LOCK_KEY = "walletchan:safe-sync";
const MAX_MARKERS = 1_000;
const INTERVAL_MS = 2 * 60_000;
const IDLE_VERIFICATION_MS = 24 * 60 * 60_000;
const ALARM_NAME = "walletchan-safe-sync";
const STALE_EFFECT_MS = 5 * 60_000;

interface SyncState {
  version: 1;
  lastSuccessfulSync: Record<string, number>;
  notificationMarkers: Record<string, number>;
}

function decode(value: unknown): SyncState {
  if (value === undefined) return { version: 1, lastSuccessfulSync: {}, notificationMarkers: {} };
  if (!value || typeof value !== "object" || Array.isArray(value) || (value as any).version !== 1) throw new Error("Invalid Safe sync state");
  const parseMap = (raw: unknown) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid Safe sync map");
    const entries = Object.entries(raw);
    if (entries.length > MAX_MARKERS) throw new Error("Safe sync map is too large");
    if (entries.some(([key, item]) => !key || key.length > 512 || !Number.isSafeInteger(item) || (item as number) < 0)) throw new Error("Invalid Safe sync marker");
    return Object.fromEntries(entries) as Record<string, number>;
  };
  return { version: 1, lastSuccessfulSync: parseMap((value as any).lastSuccessfulSync), notificationMarkers: parseMap((value as any).notificationMarkers) };
}

async function readSyncState(): Promise<SyncState> {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  try {
    return decode(stored[STORAGE_KEY]);
  } catch {
    // A damaged scheduling cache cannot block proposal or execution recovery.
    return decode(undefined);
  }
}

async function recordVerification(key: string) {
  return withStorageLock(LOCK_KEY, async () => {
    const current = await readSyncState();
    const entries = Object.entries({ ...current.lastSuccessfulSync, [key]: Date.now() })
      .sort((a, b) => b[1] - a[1]).slice(0, MAX_MARKERS);
    await chrome.storage.local.set({
      [STORAGE_KEY]: { ...current, lastSuccessfulSync: Object.fromEntries(entries) },
    });
  });
}

async function notifyTransition(proposal: SafeProposalRecord, previousState: SafeProposalRecord["state"] | undefined, hasLocalOwner: boolean, liveNonce: `${bigint}`) {
  const transition = proposal.state === "readyToExecute" &&
      getSafeProposalNoncePosition(proposal.transaction.nonce, liveNonce) === "current"
    ? "ready"
    : hasLocalOwner && proposal.state === "awaitingApprovals" && previousState === undefined
      ? "approval"
      : null;
  if (!transition) return;
  const marker = `${proposal.id}:${transition}`;
  if (!(await claimSafeNotification(marker))) return;
  try {
    await chrome.notifications.create(`safe-${transition}-${proposal.safeTxHash}`, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: transition === "ready" ? "Safe proposal ready" : "Safe approval needed",
      message: transition === "ready" ? "A Safe proposal has enough approvals to execute." : "A Safe proposal needs one of your linked owners.",
    });
  } catch { /* Notifications are best effort. */ }
}

async function notifyConfigurationChange(accountId: string, chainId: number, configEpoch: string) {
  const marker = `${accountId}:${chainId}:configuration-changed:${configEpoch}`;
  if (!(await claimSafeNotification(marker))) return;
  try {
    await chrome.notifications.create(`safe-config-${accountId}-${chainId}`, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: "Safe security changed",
      message: "Owners, threshold, or a Safe security extension changed. Review the Safe before taking action.",
    });
  } catch { /* Notifications are best effort. */ }
}

async function syncSafeRecords(
  safes: SafeAccountRecord[],
  accounts: Account[],
  accountId?: string,
): Promise<void> {
  const { lastSuccessfulSync } = await readSyncState();
  const proposals = await getSafeProposals();
  for (const safe of safes) {
    for (const snapshot of Object.values(safe.chains)) {
      const key = `${snapshot.chainId}:${safe.address}`;
      try {
        // Service data can trigger verification, never authorize an action.
        // A service outage must not suppress local reconciliation or the daily check.
        const page = fetchSafePendingTransactions(snapshot.chainId, safe.address).then(raw =>
          raw && typeof raw === "object" && "results" in raw &&
          Array.isArray(raw.results) && raw.results.length <= 100 ? raw.results : null,
        ).catch(() => null);
        const age = Date.now() - lastSuccessfulSync[key];
        const fresh = age >= 0 && age < (accountId ? INTERVAL_MS : IDLE_VERIFICATION_MS);
        const pending = proposals.some(item => item.safeAccountId === safe.accountId &&
          item.chainId === snapshot.chainId && isPendingSafeProposal(item));
        // The service also returns unexecuted alternatives at already consumed nonces.
        if (fresh && !pending) {
          const incoming = (await page)?.some(item => Number.isSafeInteger(item?.nonce) &&
            BigInt(item.nonce) >= BigInt(snapshot.nonce));
          if (!incoming) continue;
        }

        const live = withDerivedSafeCapability(await verifySafeOnchainState({
          chainId: snapshot.chainId,
          safeAddress: safe.address,
          transactionService: snapshot.transactionService,
        }), accounts);
        if (live.configEpoch !== snapshot.configEpoch) {
          const affected = (await getSafeProposals()).filter((item) =>
            item.safeAccountId === safe.accountId &&
            item.chainId === snapshot.chainId &&
            !["executed", "cancelled", "replaced", "failed"].includes(item.state),
          );
          await Promise.all(affected.map((item) => updateSafeProposal(item.id, (current) => {
            const executionPending = hasUnresolvedSafeExecution(current);
            return {
              ...current,
              state: executionPending
                ? current.state === "executing" ? "executing" : "ambiguous"
                : "blocked",
              effectClaim: executionPending ? current.effectClaim : undefined,
              error: executionPending
                ? current.error
                : "Safe configuration changed; create and review a new proposal",
              updatedAt: Date.now(),
            };
          })));
          await notifyConfigurationChange(safe.accountId, snapshot.chainId, live.configEpoch);
        }
        await importVerifiedSafeAccount({
          address: safe.address,
          importedBy: safe.importedBy,
          snapshots: [live],
        });
        await reconcileSafeProposalNonceQueue({
          safeAccountId: safe.accountId,
          chainId: live.chainId,
          liveNonce: live.nonce,
          threshold: live.threshold,
        });
        // Only a completed on-chain check advances this clock. Empty service
        // polls must never postpone the daily configuration check.
        await recordVerification(key).catch(() => undefined);
        const results = await page;
        if (!results) continue;
        for (const item of results) {
          const remote = await validateServiceTransaction({ value: item, safeAccountId: safe.accountId, snapshot: live, safeAddress: safe.address });
          const previous = await getSafeProposal(remote.id);
          const merged = previous
            ? await updateSafeProposal(remote.id, (current) =>
                mergeSafeServiceProposal(current, remote))
            : await createSafeProposal(remote);
          await notifyTransition(
            merged,
            previous?.state,
            getLinkedSafeOwners(live, accounts).some((owner) =>
              !merged.confirmations.some((confirmation) =>
                confirmation.ownerAddress === owner.ownerAddress)),
            live.nonce,
          );
        }
        if (live.transactionService !== "supported") {
          await importVerifiedSafeAccount({
            address: safe.address,
            importedBy: safe.importedBy,
            snapshots: [{ ...live, transactionService: "supported" }],
          });
        }
      } catch {
        // Service/RPC outages never delete or downgrade locally durable data.
      }
    }
  }
  await recoverInterruptedSafeProposalEffects({
    minimumAgeMs: STALE_EFFECT_MS,
    safeAccountId: accountId,
  });
  const executions = (await getSafeProposals()).filter((item) =>
    (item.state === "executing" || item.state === "ambiguous") &&
    (!!item.transactionHash || !!item.userOperationHash));
  executions
    .filter((item) => !accountId || item.safeAccountId === accountId)
    .forEach((item) => startSafeExecutionReconciliation(item.id));
  await Promise.all(executions
    .filter((item) => !accountId || item.safeAccountId === accountId)
    .map((item) => reconcileSafeExecution(item.id).catch(() => undefined)));
}

let syncQueue: Promise<void> = Promise.resolve();
let fullSync: Promise<void> | null = null;
const accountSyncs = new Map<string, Promise<void>>();

function enqueueSafeSync(work: () => Promise<void>): Promise<void> {
  const queued = syncQueue.then(work, work);
  syncQueue = queued.catch(() => undefined);
  return queued;
}

export function syncSafeAccounts(): Promise<void> {
  if (fullSync) return fullSync;
  const work = enqueueSafeSync(async () => {
    const [safes, accounts] = await Promise.all([getSafeAccountRecords(), getAccounts()]);
    await syncSafeRecords(safes, accounts);
  });
  fullSync = work;
  const clearFullSync = () => {
    if (fullSync === work) fullSync = null;
  };
  void work.then(clearFullSync, clearFullSync);
  return work;
}

export function syncSafeAccount(accountId: string): Promise<void> {
  if (!accountId || accountId.length > 128) {
    return Promise.reject(new Error("Invalid Safe account ID"));
  }
  // A background pass may skip this Safe under its longer idle TTL.
  const existing = accountSyncs.get(accountId);
  if (existing) return existing;

  const work = enqueueSafeSync(async () => {
    const [safes, accounts] = await Promise.all([getSafeAccountRecords(), getAccounts()]);
    const safe = safes.find((candidate) => candidate.accountId === accountId);
    if (!safe) throw new Error("Safe account not found");
    await syncSafeRecords([safe], accounts, accountId);
  });
  accountSyncs.set(accountId, work);
  const clearAccountSync = () => {
    if (accountSyncs.get(accountId) === work) accountSyncs.delete(accountId);
  };
  void work.then(clearAccountSync, clearAccountSync);
  return work;
}

export function startSafeSync(): void {
  // Any durable claim visible during worker startup belonged to a worker that
  // no longer exists. Recover it immediately, while retaining ambiguous
  // publication/execution evidence for reconciliation.
  void recoverInterruptedSafeProposalEffects({ recoverActiveClaims: true })
    .then(() => replayCancelledSafeProposalRoutes())
    .then(() => reconcilePendingSafeExecutions())
    .catch(() => undefined);
  // MV3 wakes for unrelated events. Preserve the alarm instead of restarting
  // the two-minute schedule and running a discovery pass on every wake.
  void chrome.alarms.get(ALARM_NAME).then(async alarm => {
    if (alarm?.periodInMinutes === INTERVAL_MS / 60_000) return;
    await chrome.alarms.create(ALARM_NAME, { periodInMinutes: INTERVAL_MS / 60_000 });
    await syncSafeAccounts();
  }).catch(() => undefined);
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM_NAME) {
      void syncSafeAccounts().catch(() => undefined);
    } else if (alarm.name === SAFE_EXECUTION_RECONCILIATION_ALARM) {
      void reconcilePendingSafeExecutions().catch(() => undefined);
    }
  });
}
