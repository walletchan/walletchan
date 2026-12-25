import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { normalizeDappOrigin, tabDappOrigin, senderDappOrigin } from "../../src/chrome/requests/dappPermissionStorage";
import * as connectionMetadata from "../../src/chrome/dapp/connectionMetadata";
import { matchesViewerDocument } from "../../src/chrome/dapp/onchainOrigin";

// Run the real connection handlers with isolated storage/windowing boundaries.
// No signer, device, network request, or real browser state is involved.
const source = await readFile(
  new URL("../../src/chrome/dapp/connectionHandlers.ts", import.meta.url), "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const siteAccountsCode = ts.transpileModule(await readFile(
  new URL("../../src/chrome/dapp/siteAccounts.ts", import.meta.url), "utf8",
), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const origin = "https://app.example";
const address = "0x1111111111111111111111111111111111111111";
const sender = { origin, frameId: 0, tab: { id: 7, url: origin, windowId: 1 } };

function harness(type = "safe", capability = "observe") {
  const state = {
    account: { id: "selected", type, address },
    record: { accountId: "selected", address, chains: { "8453": { capability } } } as any,
    permission: false,
    additional: [] as any[],
    ids: [] as string[],
    featureEnabled: true,
    tabUrl: origin,
    pending: [] as any[],
    results: new Map<string, any>(),
    prompts: 0,
    cancelled: [] as string[][],
    notified: [] as string[],
  };
  const dependencies: Record<string, any> = {
    "./connectionMetadata": connectionMetadata,
    "./onchainOrigin": { matchesViewerDocument },
    "../accountStorage": {
      getActiveAccount: async () => state.account,
      getTabAccount: async () => state.account,
      clearTabAccount: async () => {},
    },
    "../requests/dappPermissionStorage": {
      normalizeDappOrigin, tabDappOrigin, senderDappOrigin,
      getDappPermission: async () => state.permission && { origin, approvedAt: 7, accountIds: state.ids },
      replaceDappAccounts: async (site: string, previous: string[], next: string[]) => {
        if (!state.permission || site !== origin || JSON.stringify(previous) !== JSON.stringify(state.ids)) return false;
        state.ids = next;
        return true;
      },
      getPendingDappConnectionRequests: async () => state.pending,
      savePendingDappConnectionRequest: async (request: any) => state.pending.push(request),
      removePendingDappConnectionRequests: async (predicate: (request: any) => boolean) => {
        const removed = state.pending.filter(predicate);
        state.pending = state.pending.filter((request) => !predicate(request));
        return removed;
      },
      grantDappPermission: async (_: unknown, ids: string[]) => { state.permission = true; state.ids = ids; },
      touchDappPermission: async () => {},
    },
    "../txHandlers": {
      writeResultToStorage: async (key: string, result: any) => state.results.set(key, result),
      openExtensionPopup: async () => { state.prompts++; },
    },
    "./accountScope": { tabHasDappAccountScope: async () => false },
    "../requests/pendingDappRequestLifecycle": {
      cancelPendingRequestsForDappOrigin: async (site: string, keep: string[]) => {
        assert.equal(site, origin);
        state.cancelled.push(keep);
      },
    },
    "../requests/pendingRequestLifecycle": {
      beginDappOriginRevocation: () => {}, finishDappOriginRevocation: () => {},
    },
    "../windowing/providerRequestSurface": { clearProviderRequestSurfaceHint: () => {} },
    "./accountRemovalPrivacy": { withDappAccountBinding: (work: () => unknown) => work() },
    "../safe/accountRepository": {
      getSafeAccountRecord: async (id: string) => state.record?.accountId === id ? state.record : null,
    },
    "../safe/featurePolicy": { isSafeFeatureEnabled: () => state.featureEnabled },
  };
  dependencies["../accounts/repository"] = { getAccounts: async () => [state.account, ...state.additional] };
  dependencies["../accounts/selectionStorage"] = dependencies["../accountStorage"];
  dependencies["./siteAccounts"] = {};
  new Function("require", "exports", siteAccountsCode)((id: string) => dependencies[id], dependencies["./siteAccounts"]);
  dependencies["./siteAccounts"].notifySiteAccounts = async (site: string) => state.notified.push(site);
  const exports: any = {};
  new Function("require", "exports", "chrome", compiled)(
    (id: string) => {
      assert.ok(id in dependencies, `Unexpected dependency: ${id}`);
      return dependencies[id];
    },
    exports,
    {
      runtime: { sendMessage: async () => {} },
      tabs: { get: async () => ({ id: 7, url: state.tabUrl }) },
    },
  );
  return { state, handlers: exports };
}

test("all account types can connect and expose only the selected address after approval", async (t) => {
  for (const type of ["privateKey", "seedPhrase", "ledger", "trezor", "gridplus", "bankr", "walletConnect", "impersonator", "safe"]) {
    await t.test(type, async () => {
      const { state, handlers } = harness(type);
      assert.deepEqual(await handlers.handleGetDappAccounts({ chainId: 1 }, sender), {
        success: true, accounts: [], accountTypes: [],
      });
      await handlers.handleRequestDappConnection({ requestId: "connect", chainId: 1 }, sender);
      assert.equal(state.prompts, 1);
      assert.equal(state.permission, false);
      assert.equal(state.results.size, 0);
      assert.deepEqual(await handlers.handleConfirmDappConnection("connect"), { success: true });
      assert.deepEqual(state.results.get("dappConnectionResult:connect"), {
        success: true, accounts: [address],
      });
      assert.deepEqual(await handlers.handleGetDappAccounts({ chainId: 1 }, sender), {
        success: true, accounts: [address], accountTypes: [type],
      });
    });
  }
});

test("Safe selection during a pending connection is independent of cached signing capability and chain", async (t) => {
  for (const capability of ["observe", "blocked", "approve", "quorumAvailable", "readyToExecute"]) {
    await t.test(capability, async () => {
      const { state, handlers } = harness("privateKey", capability);
      await handlers.handleRequestDappConnection({ requestId: "connect", chainId: 1 }, sender);
      state.account = { id: "safe", type: "safe", address };
      state.record.accountId = "safe";
      assert.deepEqual(await handlers.handleConfirmDappConnection("connect"), { success: true });
      assert.deepEqual(state.results.get("dappConnectionResult:connect").accounts, [address]);
      // A previously granted site gets the same address when reconnecting.
      await handlers.handleRequestDappConnection({ requestId: "again", chainId: 1 }, sender);
      assert.deepEqual(state.results.get("dappConnectionResult:again").accounts, [address]);
      assert.equal(state.prompts, 1);
    });
  }
});

test("Safe connection still requires an imported record and enabled provider feature", async (t) => {
  for (const failure of ["missing-record", "feature-disabled"]) {
    await t.test(failure, async () => {
      const { state, handlers } = harness();
      await handlers.handleRequestDappConnection({ requestId: "pending", chainId: 1 }, sender);
      if (failure === "missing-record") state.record = null;
      else state.featureEnabled = false;
      assert.equal((await handlers.handleConfirmDappConnection("pending")).success, false);
      assert.equal(state.permission, false);
      await handlers.handleRequestDappConnection({ requestId: "new", chainId: 1 }, sender);
      assert.equal(state.results.get("dappConnectionResult:new").code, 4200);
      state.permission = true;
      assert.deepEqual((await handlers.handleGetDappAccounts({}, sender)).accounts, []);
    });
  }
});

test("Safe connection preserves rejection, subframe, and navigation protections", async () => {
  const { state, handlers } = harness();
  await handlers.handleRequestDappConnection({ requestId: "frame" }, { ...sender, frameId: 1 });
  assert.equal(state.results.get("dappConnectionResult:frame").code, 4100);
  assert.equal(state.prompts, 0);
  await handlers.handleRequestDappConnection({ requestId: "reject" }, sender);
  await handlers.handleRejectDappConnection("reject");
  assert.equal(state.results.get("dappConnectionResult:reject").code, 4001);
  assert.equal(state.permission, false);
  await handlers.handleRequestDappConnection({ requestId: "navigate" }, sender);
  state.tabUrl = "https://other.example";
  assert.equal((await handlers.handleConfirmDappConnection("navigate")).success, false);
  assert.equal(state.permission, false);
});

test("the open connection picker offers every account without a Safe capability lookup", async () => {
  const pickerSource = await readFile(
    new URL("../../src/components/DappConnectionAccountSelector.tsx", import.meta.url), "utf8",
  );
  const pickerCode = ts.transpileModule(pickerSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React, jsxFactory: "element",
    },
    fileName: "DappConnectionAccountSelector.tsx",
  }).outputText;
  const accounts = ["privateKey", "seedPhrase", "ledger", "trezor", "gridplus", "bankr", "walletConnect", "impersonator", "safe"]
    .map((type) => ({ id: type, type, address }));
  const rows: any[] = [];
  let saveButton!: { isDisabled?: boolean; onClick: () => Promise<void> };
  let draft: string[] = [];
  const effects: (() => void)[] = [];
  let stateIndex = 0;
  const hooks = {
    useState: (initial: unknown) => stateIndex++ === 0 ? [true, () => {}] :
      stateIndex === 2 ? [draft, (change: (ids: string[]) => string[]) => { draft = change(draft); }] : [initial, () => {}],
    useRef: () => ({ current: null }),
    useCallback: (callback: unknown) => callback,
    useEffect: (effect: () => void) => effects.push(effect),
  };
  const identities = {
    getDisplayName: (account: any) => account.id,
    getEnsAvatar: () => null,
    getSecondaryIdentity: () => address,
  };
  const exports: any = {};
  new Function("require", "exports", "element", "requestAnimationFrame", "document", "React", pickerCode)(
    (id: string) => {
      if (id === "react") return hooks;
      if (id.endsWith("useBundleRanks")) return { useBundleRanks: (addresses: string[]) => {
        assert.deepEqual(addresses, []);
        return { access: undefined };
      } };
      if (id.endsWith("useAccountIdentityLabels")) return { useAccountIdentityLabels: () => identities };
      if (id.endsWith("useVisibleIdentityAddresses")) return { useVisibleIdentityAddresses: () => [] };
      if (id.endsWith("useSeedGroupMap")) return { useSeedGroupMap: () => ({}) };
      if (id.endsWith("accountIdentityLabels")) return { getWalletTypeLabel: (account: any) => account.type };
      if (id.endsWith("accountExplorerUtils")) return { getDefaultAccountExplorerUrl: () => "https://example.com" };
      if (id.endsWith("addressUtils")) return { truncateAddress: () => address };
      return new Proxy({}, { get: (_target, name) => name });
    },
    exports,
    (type: string, props: any) => {
      if (type === "AccountPickerRow") rows.push(props);
      if (type === "Button") saveButton = props;
    },
    () => 0,
    { addEventListener: () => {} },
    { Fragment: "Fragment" },
  );
  let disconnected = false;
  const selected = [accounts[6], accounts[2]];
  const ordered = [...selected, ...accounts.filter(account => !selected.includes(account))];
  const render = () => exports.default({ accounts, selected, chainId: 1, gear: true,
    onEmpty: () => { disconnected = true; },
    onSave: () => assert.fail("Toggling a row must not save") });
  render();
  // Running mount effects would fail if the picker still needed a Safe RPC.
  for (const effect of effects) effect();
  assert.deepEqual(rows.map(row => row.account), ordered);
  for (const row of rows) {
    assert.equal(row.isDisabled, false, row.account.type);
    assert.equal(row.statusLabel, undefined, row.account.type);
    row.onSelect();
  }
  assert.deepEqual(draft, ordered.map((account) => account.id));
  for (const row of rows) row.onSelect();
  assert.deepEqual(draft, []);
  stateIndex = 0;
  rows.length = 0;
  render();
  assert.deepEqual(rows.map(row => row.account), ordered);
  assert.ok(!saveButton.isDisabled);
  assert.equal(disconnected, false);
  await saveButton.onClick();
  assert.equal(disconnected, true);
});

test("viewer approval checks the current document for every account type", async (t) => {
  const root = "chrome-extension://walletchan/";
  const url = root + "viewer.html?name=dao.wei";
  const viewer = { ...sender, origin: root.slice(0, -1), url, documentId: "live", tab: { ...sender.tab, url } };
  const original = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  Object.defineProperty(globalThis, "chrome", { configurable: true, value: { runtime: {
    getURL: (path: string) => root + path,
    getContexts: async ({ documentIds }: { documentIds: string[] }) =>
      documentIds[0] === "live" ? [{ documentUrl: url }] : [],
  } } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "chrome", original);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  for (const type of ["privateKey", "seedPhrase", "ledger", "trezor", "gridplus", "bankr", "walletConnect", "impersonator", "safe"]) {
    await t.test(type, async () => {
      const { state, handlers } = harness(type);
      state.tabUrl = url;
      await handlers.handleRequestDappConnection({ requestId: "old_prompt", chainId: 1 }, viewer);
      assert.equal(state.pending[0].origin, "onchain://dao.wei");
      assert.equal((await handlers.handleConfirmDappConnection("old_prompt")).success, false);
      assert.equal(state.permission, false);
      await handlers.handleRequestDappConnection({ requestId: "live_prompt", chainId: 1 }, viewer);
      assert.equal((await handlers.handleConfirmDappConnection("live_prompt")).success, true);
      assert.deepEqual((await handlers.handleGetDappAccounts({}, viewer)).accounts, [address]);
    });
  }
});

test("a new tab reconnects with its approved wallet selection before the last site account", async () => {
  const { state, handlers } = harness("privateKey");
  const b = { id: "b", type: "seedPhrase", address: "0x" + "b".repeat(40) };
  state.additional = [b];
  state.permission = true;
  state.ids = [b.id, state.account.id];
  const fresh = { ...sender, tab: { ...sender.tab, id: 9 } };
  const initial = await handlers.handleGetDappAccounts({}, fresh);
  assert.deepEqual(initial.accounts, [address, b.address]);
  assert.deepEqual(initial.accountTypes, ["privateKey", "seedPhrase"]);
  await handlers.handleRequestDappConnection({requestId:"revisit"}, fresh);
  assert.deepEqual(state.results.get("dappConnectionResult:revisit").accounts, initial.accounts);
  assert.deepEqual(state.ids, ["b", "selected"], "tab order never edits the grant");
  assert.equal(state.prompts, 0);
});

test("connection grants stay pinned across wallet switches and reconnects", async () => {
  const { state, handlers } = harness("privateKey");
  const second = { id: "second", type: "seedPhrase", address: "0x" + "2".repeat(40) };
  const hidden = { id: "hidden", type: "ledger", address: "0x" + "3".repeat(40) };
  state.additional.push(second, hidden);
  await handlers.handleRequestDappConnection({ requestId: "multi" }, sender);
  for (const invalid of [[], ["missing"], ["selected", "selected"]]) {
    assert.equal((await handlers.handleConfirmDappConnection("multi", invalid)).success, false);
    assert.equal(state.permission, false);
  }
  assert.equal((await handlers.handleConfirmDappConnection("multi", ["second", "selected"])).success, true);
  assert.deepEqual(state.results.get("dappConnectionResult:multi").accounts, [address, second.address]);
  state.additional = [state.account, second];
  state.account = hidden;
  assert.deepEqual((await handlers.handleGetDappAccounts({}, sender)).accounts, [address, second.address]);
  await handlers.handleRequestDappConnection({ requestId: "again" }, sender);
  assert.deepEqual(state.results.get("dappConnectionResult:again").accounts, [address, second.address]);
  assert.deepEqual((await handlers.handleGetDappAccounts({}, { ...sender, frameId: 1 })).accounts, []);
});

test("an origin grant migrates once, selects only approved accounts and rejects stale edits", async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  const second = "https://second.example";
  const closed = "https://closed.example";
  const db: Record<string, any> = {
    accounts: ["a", "b", "c"].map((id) => ({ id, type: "privateKey", address: "0x" + id.repeat(40) })),
    tabAccounts: { 7: "a", 8: "c" },
    dappPermissions: { [origin]: { origin }, [closed]: { origin: closed }, [second]: { origin: second, accountIds: ["b"] } },
  };
  const tabs = [{ id: 7, url: origin }, { id: 8, url: second }, { id: 9, url: origin + "/path" }];
  const events: number[] = [];
  Object.defineProperty(globalThis, "chrome", { configurable: true, value: {
    runtime: { sendMessage: async () => {} },
    storage: {
      local: { get: async (key: string) => structuredClone({ [key]: db[key] }),
        set: async (values: object) => Object.assign(db, structuredClone(values)) },
      sync: { get: async () => ({activeAccountId: "a"}) },
    },
    tabs: { get: async (id: number) => tabs.find(tab => tab.id === id), query: async () => tabs,
      sendMessage: async (id: number) => { events.push(id); } },
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "chrome", original);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  const { migrateDappPermissions, replaceDappAccounts } = await import("../../src/chrome/requests/dappPermissionStorage");
  const { siteRequestAccount, selectSiteAccount } = await import("../../src/chrome/dapp/siteAccounts");
  await migrateDappPermissions();
  db.tabAccounts[7] = "c";
  await migrateDappPermissions();
  assert.deepEqual(db.dappPermissions[origin].accountIds, ["a"]);
  assert.equal(db.dappPermissions[closed], undefined);
  assert.deepEqual(db.dappPermissions[second].accountIds, ["b"]);
  db.dappPermissions[origin].approvedAt = 42;
  assert.equal(await replaceDappAccounts(origin, ["a"], ["a", "b"], 41), false);
  assert.equal(await replaceDappAccounts(origin, ["a"], ["a", "b"], 42), true);
  await selectSiteAccount(7, "c");
  assert.deepEqual(events, []);
  assert.equal((await siteRequestAccount(origin))?.id, "a");
  assert.equal(await siteRequestAccount(origin, db.accounts[2].address), null);
  await selectSiteAccount(7, "b");
  assert.deepEqual(events, [7, 9]);
  assert.deepEqual(db.dappPermissions[origin].accountIds, ["b", "a"]);
  assert.equal((await siteRequestAccount(origin, db.accounts[0].address))?.id, "a");
  // A new tab picks global A even though B was last used at the site.
  db.tabAccounts[7] = "b";
  assert.equal((await siteRequestAccount(origin, undefined, 9))?.id, "a");
  assert.equal((await siteRequestAccount(origin, undefined, 7))?.id, "b");
  assert.equal((await siteRequestAccount(origin, db.accounts[1].address, 9))?.id, "b");
  assert.equal(await siteRequestAccount(origin, db.accounts[2].address, 9), null);
  const { selectBrowserTabAccount } = await import("../../src/chrome/accounts/tabResolver");
  Object.assign(chrome.storage.sync, { set: async () => {} });
  await selectBrowserTabAccount(9, "b");
  assert.deepEqual(events, [7, 9, 9], "refresh this tab even when B is first in storage");
  assert.equal((await siteRequestAccount(origin, undefined, 9))?.id, "b");
  assert.equal(await replaceDappAccounts(origin, ["a", "b"], ["c"]), false);
  assert.equal(await siteRequestAccount(second, address), null);
});

test("Settings edits only a current grant, preserves site order and cancels removed accounts", async () => {
  const { state, handlers } = harness("privateKey");
  state.permission = true;
  state.ids = ["second"];
  state.additional.push({ id: "second", type: "ledger", address: "0x" + "2".repeat(40) });
  state.tabUrl = "https://unrelated.example";
  const update = handlers.handleUpdateDappAccounts;
  const edit = { source: "settings", origin, approvedAt: 7, previous: ["second"], accountIds: ["second", "selected"] };
  await assert.rejects(update({ ...edit, source: undefined, tabId: 7 }));
  await assert.rejects(update({ ...edit, source: undefined }));
  await assert.rejects(update({ ...edit, origin: state.tabUrl }));
  await assert.rejects(update({ ...edit, approvedAt: 6 }));
  await assert.rejects(update({ ...edit, tabId: 7 }));
  for (const accountIds of [[], ["unknown"], ["second", "second"]]) {
    await assert.rejects(update({ ...edit, accountIds }));
  }
  assert.deepEqual(await update(edit), { success: true });
  assert.deepEqual(state.ids, ["second", "selected"]);
  await assert.rejects(update(edit));
  assert.deepEqual(state.cancelled, []);
  await update({ ...edit, previous: state.ids, accountIds: ["selected"] });
  assert.deepEqual(state.ids, ["selected"]);
  assert.deepEqual(state.cancelled, [["selected"]]);
  assert.deepEqual(state.notified, [origin, origin]);
  state.permission = false;
  await assert.rejects(update({ ...edit, previous: state.ids }));
  assert.equal(state.permission, false);
});
