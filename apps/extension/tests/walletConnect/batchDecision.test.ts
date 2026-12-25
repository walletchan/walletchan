import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import { watchBatchSubmissions, flushWalletConnectTerminalResponses } from "../../src/chrome/walletConnect/outbox";
import { claimWalletConnectRemoteRequest, getWalletConnectPendingRequest, withWalletConnectPendingRoute } from "../../src/chrome/walletConnect/storage";
import { BUNDLE_STATUS, type BundleStatus } from "../../src/chrome/erc5792Types";
import { saveBundleStatus, updateBundleStatus } from "../../src/chrome/batch/bundleStatusStorage";

test("wallet_sendCalls waits through review, rejects inline, and recovers submissions without replaying calls", async () => {
  const harness = createChromeStorageHarness();
  const responses: any[] = [];
  const topic = "paired";
  const method = "wallet_sendCalls";
  let offline = false;
  const kit = {
    getActiveSessions: () => ({ [topic]: {} }),
    async respondSessionRequest({ response }: any) {
      if (offline) throw new Error("Relay unavailable");
      responses.push(response);
    },
  };
  let changed: ((changes: any, area: string) => void) | undefined;
  chrome.storage.onChanged.addListener = listener => { changed = listener; };
  chrome.storage.onChanged.removeListener = listener => { if (listener === changed) changed = undefined; };
  const stop = watchBatchSubmissions(kit, () => true);
  const queue = async (requestId: number) => {
    const id = "bundle-" + requestId;
    const claim = await claimWalletConnectRemoteRequest(topic, requestId, method);
    assert.ok(claim.acquired);
    const walletConnect = { topic, requestId, method };
    await withWalletConnectPendingRoute({ ...walletConnect, id, kind: "batch", timestamp: Date.now() },
      () => saveBundleStatus({ id, chainId: 1, atomic: false, status: BUNDLE_STATUS.PENDING, createdAt: Date.now(), walletConnect }),
      claim.claimId);
    return id;
  };
  const update = async (id: string, patch: Partial<BundleStatus>) => {
    const oldValue = harness.snapshot("local").bundleStatuses;
    await updateBundleStatus(id, patch);
    changed?.({ bundleStatuses: { oldValue, newValue: harness.snapshot("local").bundleStatuses } }, "local");
    await setImmediate();
  };
  const txHash = "0x" + "ab".repeat(32);
  try {
    const first = await queue(1);
    await update(first, { atomic: true });
    await flushWalletConnectTerminalResponses(kit);
    assert.deepEqual(responses, []);
    assert.equal((await claimWalletConnectRemoteRequest(topic, 1, method)).acquired, false);
    await update(first, { status: BUNDLE_STATUS.OFFCHAIN_FAILURE, error: "User rejected batch transaction" });
    assert.equal(responses[0].error.code, 4001);
    assert.equal(await getWalletConnectPendingRequest(first), null);

    const retry = await queue(2);
    await update(retry, { status: BUNDLE_STATUS.PENDING, txHash });
    assert.deepEqual(responses[1], { jsonrpc: "2.0", id: 2, result: { id: retry } });
    await update(retry, { status: BUNDLE_STATUS.CONFIRMED });
    assert.equal(responses.length, 2);

    const failed = await queue(3);
    await update(failed, { status: BUNDLE_STATUS.OFFCHAIN_FAILURE, error: "RPC rejected broadcast" });
    assert.equal(responses[2].error.code, -32000);

    const partial = await queue(4);
    offline = true;
    await update(partial, { txHashes: [txHash], status: BUNDLE_STATUS.PARTIAL_REVERT });
    assert.equal((await getWalletConnectPendingRequest(partial))?.terminalResponse?.kind, "result");
    offline = false;
    stop();
    const recovered = await queue(5);
    await update(recovered, { txHash });
    const mismatch = await queue(6);
    await update(mismatch, { txHash, walletConnect: { topic, requestId: 999, method } });
    assert.equal(responses.length, 3);
    await flushWalletConnectTerminalResponses(kit);
    assert.deepEqual(responses.slice(3).map(r => r.result.id).sort(), [partial, recovered]);
    await flushWalletConnectTerminalResponses(kit);
    assert.equal(responses.length, 5);
  } finally {
    stop();
    harness.restore();
  }
});
