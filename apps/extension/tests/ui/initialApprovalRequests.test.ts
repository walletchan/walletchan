import assert from "node:assert/strict";
import test from "node:test";

import { loadInitialApprovalRequestsWith } from "../../src/app/initialApprovalRequests";
import {
  applyInitialApprovalRoute,
  resolveHintedInitialApprovalRoute,
} from "../../src/app/initialApprovalRoute";

function immediateDependencies() {
  let now = 0;
  return {
    now: () => now,
    delay: async (milliseconds: number) => {
      now += milliseconds;
    },
  };
}

test("cold approval bootstrap loads every request family once without a hint", async () => {
  const calls = [0, 0, 0, 0, 0];
  const lists = await loadInitialApprovalRequestsWith(
    null,
    [0, 1, 2, 3, 4].map(
      (index) => async () => {
        calls[index] += 1;
        return [{ index }];
      },
    ) as any,
    immediateDependencies(),
  );

  assert.deepEqual(calls, [1, 1, 1, 1, 1]);
  assert.deepEqual(lists.map((list) => list[0]), [
    { index: 0 },
    { index: 1 },
    { index: 2 },
    { index: 3 },
    { index: 4 },
  ]);
});

for (const { requestType, slot, id, expected } of [
  { requestType: "i_signatureRequest", slot: 1, id: "sig-1", expected: [1, 2, 1, 1, 1] },
  { requestType: "i_walletSendCalls", slot: 3, id: "batch-1", expected: [1, 1, 1, 1, 1] },
  { requestType: "i_dappAccounts", slot: 4, id: "connect-1", expected: [1, 1, 1, 1, 2] },
] as const) {
  test(`hinted approval loads ${requestType} until its request is available`, async () => {
    const calls = [0, 0, 0, 0, 0];
    const loaders = calls.map((_, index) => async () => {
      calls[index] += 1;
      return index === slot && calls[index] === expected[slot] ? [{ id }] : [];
    }) as any;
    const lists = await loadInitialApprovalRequestsWith(
      { requestType, createdAt: 0 },
      loaders,
      immediateDependencies(),
    );
    assert.deepEqual(calls, expected);
    assert.deepEqual(lists[slot], [{ id }]);
  });
}

test("hinted approval routing selects the newest request from every family", () => {
  const lists = [
    [{ id: "tx-old" }, { id: "tx-new" }],
    [{ id: "sig-old" }, { id: "sig-new" }],
    [{ id: "permission-old" }, { id: "permission-new" }],
    [{ id: "batch-old" }, { id: "batch-new" }],
    [{ id: "connect-old" }, { id: "connect-new" }],
  ] as any;
  const cases = [
    ["i_sendTransaction", "transaction", "tx-new"],
    ["i_signatureRequest", "signature", "sig-new"],
    ["i_walletExecutionPermissions", "permission", "permission-new"],
    ["i_walletSendCalls", "batch", "batch-new"],
    ["i_dappAccounts", "dappConnection", "connect-new"],
  ] as const;

  for (const [requestType, kind, id] of cases) {
    const route = resolveHintedInitialApprovalRoute(
      { requestType, createdAt: 0 },
      lists,
    );
    assert.equal(route?.kind, kind);
    assert.equal(route?.request.id, id);
  }
});

test("every hinted family opens its matching confirmation view", () => {
  const selected: string[] = [];
  const views: string[] = [];
  const setters = {
    setSafe: (request: any) => selected.push(`safe:${request.id}`),
    setTransaction: (request: any) => selected.push(`tx:${request.id}`),
    setSignature: (request: any) => selected.push(`sig:${request.id}`),
    setPermission: (request: any) => selected.push(`permission:${request.id}`),
    setBatch: (request: any) => selected.push(`batch:${request.id}`),
    setDappConnection: (request: any) => selected.push(`connect:${request.id}`),
    setView: (view: any) => views.push(view),
  };
  const routes = [
    { kind: "transaction", request: { id: "tx" } },
    { kind: "signature", request: { id: "sig" } },
    { kind: "permission", request: { id: "permission" } },
    { kind: "batch", request: { id: "batch" } },
    { kind: "dappConnection", request: { id: "connect" } },
  ] as any[];

  for (const route of routes) applyInitialApprovalRoute(route, setters);

  assert.deepEqual(selected, [
    "tx:tx",
    "sig:sig",
    "permission:permission",
    "batch:batch",
    "connect:connect",
  ]);
  assert.deepEqual(views, [
    "txConfirm",
    "signatureConfirm",
    "erc7715PermissionConfirm",
    "batchTxConfirm",
    "dappConnectionConfirm",
  ]);
});

for (const [requestType, routeKind] of [["i_sendTransaction", "injected"], ["i_walletSendCalls", "erc5792"]] as const) {
  test(`cold ${requestType} bootstrap finds Safe drafts instead of waiting for an EOA queue`, async () => {
    let reads = 0;
    const proposal = { id: "safe-request", safeAccountId: "safe", createdAt: 100, route: { kind: routeKind } } as any;
    const lists = await loadInitialApprovalRequestsWith(
      { requestType, createdAt: 100 },
      [async () => [], async () => [], async () => [], async () => [], async () => [],
        async () => ++reads === 2 ? [proposal] : []],
      immediateDependencies(),
    );
    assert.equal(reads, 2);
    assert.deepEqual(resolveHintedInitialApprovalRoute({ requestType, createdAt: 100 }, lists as any), {
      kind: "safe", request: proposal,
    });
  });
}

test("an earlier Safe proposal cannot steal a new EOA request hint", () => {
  const lists = [[{ id: "new-eoa" }], [], [], [], [], [{
    id: "old-safe", createdAt: 99, route: { kind: "injected" },
  }]] as any;
  assert.equal(resolveHintedInitialApprovalRoute({ requestType: "i_sendTransaction", createdAt: 100 }, lists)?.kind, "transaction");
});

test("Safe routing delegates the proposal identity without selecting an EOA view", () => {
  let proposalId = "";
  applyInitialApprovalRoute({ kind: "safe", request: { id: "safe-id" } as any }, {
    setSafe: (request) => { proposalId = request.id; },
    setTransaction: () => assert.fail(), setSignature: () => assert.fail(),
    setPermission: () => assert.fail(), setBatch: () => assert.fail(),
    setDappConnection: () => assert.fail(), setView: () => assert.fail(),
  });
  assert.equal(proposalId, "safe-id");
});
