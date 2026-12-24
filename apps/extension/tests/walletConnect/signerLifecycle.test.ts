import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

test("pair, reconnect the pinned account and sign through an isolated client", async () => {
  const phone = privateKeyToAccount(generatePrivateKey());
  const address = phone.address.toLowerCase();
  const accounts: any[] = [];
  const sessions = new Map<string, any>();
  const requests: any[] = [];
  let grant: (session: any) => void = () => {};
  let options: any;
  let reject = false;
  let discarded = "";
  let unlocked = true;
  let respondingWallet = phone;
  const client = {
    session: {
      getAll: () => [...sessions.values()], get: (topic: string) => sessions.get(topic),
      get keys() { return [...sessions.keys()]; },
    },
    connect: async () => ({
      uri: "wc:example@2", approval: () => new Promise(resolve => { grant = resolve; }),
    }),
    request: async (input: any) => {
      if (reject) throw { code: 4001 };
      requests.push(input);
      if (input.request.method === "eth_sendTransaction") return "0x" + "1".repeat(64);
      if (input.request.method === "eth_signTypedData_v4") {
        return respondingWallet.signTypedData(JSON.parse(input.request.params[1]));
      }
      return respondingWallet.signMessage({ message: { raw: input.request.params[0] } });
    },
    disconnect: async ({ topic }: { topic: string }) => sessions.delete(topic),
  };
  const approve = async (topic: string, signer = address, url = "https://example.org") => {
    const session = {
      topic, expiry: Date.now() / 1000 + 900, peer: { metadata: { url } },
      namespaces: { eip155: { accounts: ["eip155:1:" + signer], methods: ["personal_sign", "eth_sendTransaction", "eth_signTypedData_v4"] } },
    };
    sessions.set(topic, session);
    grant(session);
    await Promise.resolve();
  };
  const local: Record<string, any> = { bundleStatuses: [], pendingBatchTxRequests: [] };
  const resumed: string[] = [];
  const originalChrome = (globalThis as any).chrome;
  (globalThis as any).chrome = { storage: { local: {
    get: async () => structuredClone(local),
    set: async (patch: object) => Object.assign(local, structuredClone(patch)),
  } } };
  const modules: Record<string, string> = {
    "../bankr/credentialBinding": "export const bindPendingBankrCredential=async row=>row",
    "./tracking": "export const trackRemoteBundle=async id=>f.resumed.push(id)",
    "./flights": "export const beginFlight=async()=>{}",
    "../requests/pendingRequestLifecycle": "export const enforcePendingRequestAuthorizationAtConfirmation=async()=>({authorized:true})",
    "../requests/pendingRequestResolution": "export const beginPendingRequestEffectLease=()=>({release(){}})",
    "../requests/pendingTxStorage": "export const savePendingTxRequest=f.restore, getPendingTxRequestById=f.pending, removePendingTxRequest=f.remove",
    "../transactions/runtime": "export const resolvePinnedAccount=f.resolve",
    "../forceInclusion/receiptPoller": "export const startReceiptPolling=f.poll",
    "../txHistoryStorage": "export const discardRejectedWalletTransaction=f.discard,addTxToHistory=async()=>{}, updateTxInHistory=f.update",
    "../walletConnect/client": 'export const PROJECT_ID="test", getWalletConnectStorageNamespace=async()=>"epoch"',
    "@/constants/externalUrls": 'export const WALLETCHAN_ICON_URL="", WALLETCHAN_SITE_URL="https://walletchan.example"',
    "@/lib/chains": "export const getVisibleChains=()=>[{chainId:1}], getStoredNetworksInfo=async()=>({})",
    "../accounts/repository": 'export const ACCOUNTS_LOCK_KEY="accounts", getAccounts=f.load, saveAccounts=f.save, getAccountById=f.lookup',
    "../onboarding/state": 'export const isOnboardingInitializationOwner=async id=>id==="owner", hasAuthoritativeWalletData=data=>!!data.accounts',
    "../storageLock": "export const withStorageLock=(_,run)=>run()",
    "../sessionCache": 'export const isWalletUnlocked=f.unlocked, resolvePasswordType=async()=>"master"',
    "../authTransition": 'export const getAuthCeremonyEpoch=()=>"epoch"',
    "../authHandlers": "export const handleUnlockWallet=()=>{}",
  };
  let pending: any;
  let tracked = "";
  let polled = "";
  (globalThis as any).__signerTest = {
    resumed,
    restore: async (row: any) => { pending = row; },
    discard: async (id: string) => { discarded = id; },
    pending: async () => pending, remove: async () => { pending = undefined; },
    resolve: async () => ({ ok: true, account: accounts[0] }),
    poll: (_: string, hash: string) => { polled = hash; },
    update: async (_: string, entry: any) => { tracked = entry.txHash; },
    init: async (o: any) => { options = o; return client; },
    load: async () => structuredClone(accounts),
    save: async (rows: any[]) => accounts.splice(0, accounts.length, ...rows),
    lookup: async (id: string) => accounts.find(row => row.id === id),
    unlocked: () => unlocked,
  };
  const server = await createServer({
    configFile: false, ssr: { noExternal: ["@walletconnect/sign-client"] }, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true },
    plugins: [{
      name: "fixture-phone", enforce: "pre",
      transform(code, id) {
        if (!id.endsWith("/walletConnectSigner/pairing.ts")) return;
        const updated = code.replace('import SignClient from "@walletconnect/sign-client";', 'const SignClient = { init: globalThis.__signerTest.init };');
        if (updated === code) throw new Error("Outbound client fixture was not installed");
        return updated;
      },
      resolveId(id) { if (Object.hasOwn(modules, id)) return "\0fake:" + id; },
      load(id) { if (id.startsWith("\0fake:")) return "const f=globalThis.__signerTest;" + modules[id.slice(6)]; },
    }],
  });
  try {
    const { manageConnection, signerFor, isOwnProposal } = await server.ssrLoadModule("/src/chrome/walletConnectSigner/pairing.ts");
    const { prepareRemoteSignature } = await server.ssrLoadModule("/src/chrome/walletConnectSigner/signature.ts");
    const command = (action: string, extra = {}) => manageConnection({ action, ...extra }, "epoch", () => {});
    const { setup } = await server.ssrLoadModule("/src/chrome/walletConnectSigner/setup.ts");
    const previousChrome = (globalThis as any).chrome;
    let master = false;
    const dependencies = {
      isTrustedWalletUiSender: () => true,
      getAuthCeremonyEpoch: () => master ? "credential" : "epoch",
      assertCurrentMasterAuthorization: (epoch: string) => assert.equal(epoch, "credential"),
      resolvePasswordType: async () => master ? "master" : null,
      sendRuntimeMessage: async () => {},
    };
    const onboard = (action: string, extra = {}, documentId = "tab") =>
      setup({ action, initializationId: "owner", ...extra }, { url: "chrome-extension://test/onboarding.html", documentId }, dependencies);
    try {
      (globalThis as any).chrome = { storage: { local: { get: async () => accounts.length ? { accounts } : {} } } };
      await assert.rejects(onboard("start", { initializationId: "wrong" }), /expired/);
      const { cancelOnboardingPairing } = await server.ssrLoadModule("/src/chrome/walletConnectSigner/onboarding.ts");
      const abandoned = await onboard("start");
      await approve("abandoned");
      cancelOnboardingPairing("owner");
      await assert.rejects(onboard("status", { id: abandoned.id }), /ended/);
      assert.equal(sessions.has("abandoned"), false);
      const { id } = await onboard("start");
      await approve("initial");
      assert.deepEqual((await onboard("status", { id })).addresses, [address]);
      assert.equal(accounts.length, 0);
      const selection = { id, addresses: [address] };
      await assert.rejects(onboard("save", selection), /master password/);
      master = true;
      await assert.rejects(onboard("save", selection, "other"), /ended/);
      await assert.rejects(onboard("save", { id, addresses: ["0x" + "23".repeat(20)] }), /approved/);
      assert.equal((await onboard("save", selection)).account.address, address);
      await assert.rejects(onboard("start"), /already initialized/);
      accounts.length = 0;
    } finally {
      (globalThis as any).chrome = previousChrome;
    }
    const first = await command("start");
    assert.ok(isOwnProposal(first.uri));
    assert.equal(options.customStoragePrefix, "walletchan-signer-epoch");
    await approve("first");
    await assert.rejects(manageConnection({ action: "save", id: first.id, addresses: [address] }, "changed", () => {}), /ended/);
    const { account } = await command("save", { id: first.id, addresses: [address] });
    assert.equal(accounts.length, 1);
    const sign = await prepareRemoteSignature(account, { signature: { method: "personal_sign", chainId: 1, params: ["0x1234", address] } });
    assert.match(await sign(), /^0x[0-9a-f]{130}$/);
    assert.equal(requests[0].chainId, "eip155:1");
    await assert.rejects(signerFor(account, 10, "eth_sendTransaction"), /Reconnect/);
    const stale = await signerFor(account, 1, "eth_sendTransaction");
    const second = await command("start");
    await approve("other", "0x" + "2".repeat(40));
    await assert.rejects(command("save", { id: second.id, expectedId: account.id, addresses: ["0x" + "2".repeat(40)] }), /requested account/);
    const third = await command("start");
    // A second WalletChan profile advertises the same app URL but owns a different proposal.
    assert.equal(isOwnProposal(third.uri), true);
    assert.equal(isOwnProposal("wc:other-profile@2"), false);
    await approve("third", address, options.metadata.url);
    const review = { accountId: account.id, accountAddress: address, accountType: account.type,
      remoteMode: "sequential", chainId: 1, params: {} };
    local.pendingBatchTxRequests = [review, { ...review, remoteCompleted: 1 },
      { ...review, params: { atomicRequired: true }, remoteMode: "atomic" }, { ...review, accountId: "other" }];
    const remote = { accountId: account.id, id: "private", binding: account.sessionBinding, count: 1 };
    const bundle = { id: "pending", status: 100, chainId: 1, remote };
    local.bundleStatuses = [bundle, { ...bundle, id: "finished", status: 200 },
      { ...bundle, id: "other-chain", chainId: 10 }, { ...bundle, id: "other-account", remote: { ...remote, accountId: "other" } }];
    sessions.get("third").namespaces.eip155.methods.push("wallet_sendCalls", "wallet_getCallsStatus");
    const preview = await command("status", { id: third.id });
    assert.deepEqual(preview.addresses, [address]);
    assert.deepEqual(preview.pendingBatchAddresses, [address]);
    assert.ok(!JSON.stringify(preview).includes("private"));
    local.bundleStatuses.push({ ...bundle, id: "created-after-selection" });
    assert.ok(sessions.has("third"));
    const saved = await command("save", { id: third.id, expectedId: account.id, addresses: [address], resumeBatches: true });
    assert.equal(saved.account.id, account.id);
    assert.deepEqual(local.pendingBatchTxRequests.map((r: any) => r.remoteMode),
      ["native", "sequential", "atomic", "sequential"]);
    assert.deepEqual(resumed, ["pending"]);
    assert.equal(local.bundleStatuses[0].remote.binding, saved.account.sessionBinding);
    assert.ok(local.bundleStatuses.slice(1).every((row: any) => row.remote.binding === account.sessionBinding));
    assert.equal(accounts.length, 1);
    await assert.rejects(stale([]), /changed/);
    const send = await signerFor(saved.account, 1, "eth_sendTransaction");
    unlocked = false;
    await assert.rejects(send([]), /Unlock/);
    assert.equal(requests.length, 1);
    unlocked = true;
    const { confirmRemoteTransaction } = await server.ssrLoadModule("/src/chrome/walletConnectSigner/transaction.ts");
    pending = { accountType: "walletConnect", accountAddress: address,
      tx: { from: address, to: address, chainId: 1, value: "21", data: "0x" } };
    reject = true;
    assert.equal((await confirmRemoteTransaction("tx", {})).error, "Rejected in the connected wallet");
    assert.equal(discarded, "tx");
    assert.equal(pending.accountId, account.id);
    assert.equal(tracked, "");
    assert.equal(polled, "");
    reject = false;
    const result = await confirmRemoteTransaction("tx", {});
    assert.equal(result.txHash, "0x" + "1".repeat(64));
    assert.equal(tracked, result.txHash);
    assert.equal(polled, result.txHash);
    assert.equal(requests[1].request.params[0].value, "0x15");
    assert.equal((await confirmRemoteTransaction("tx", {})).success, false);
    assert.equal(requests.length, 2);
    const data = {
      domain: { name: "Test", chainId: 1 },
      types: { Note: [{ name: "content", type: "string" }] },
      primaryType: "Note", message: { content: "Hello" },
    };
    const typed = (chainId: number) => prepareRemoteSignature(saved.account, {
      signature: { method: "eth_signTypedData_v4", chainId, params: [address, data] },
    });
    const signTyped = await typed(1);
    assert.match(await signTyped(), /^0x[0-9a-f]{130}$/);
    assert.deepEqual(JSON.parse(requests[2].request.params[1]), data);
    respondingWallet = privateKeyToAccount(generatePrivateKey());
    await assert.rejects(signTyped(), /does not match/);
    data.domain.chainId = 10;
    await assert.rejects(typed(1), /mismatch/);
    assert.equal(requests.length, 4);
    sessions.clear();
    await assert.rejects(signerFor(saved.account, 1, "eth_sendTransaction"), /Reconnect/);
  } finally {
    await server.close();
    (globalThis as any).chrome = originalChrome;
    delete (globalThis as any).__signerTest;
  }
});
