import assert from "node:assert/strict";
import test from "node:test";
import "fake-indexeddb/auto";
import { zeroAddress, zeroHash } from "viem";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import {
  buildErc7710DelegationTypedData,
  buildSignedErc7710Delegation,
  encodeDisableErc7710Delegation,
} from "../../src/chrome/erc7715/delegationSigning";
import { getErc7715PermissionGrantById } from "../../src/chrome/erc7715/grantStorage";
import { handleInitiateErc7715PermissionRevoke } from "../../src/chrome/erc7715/revocation";
import { markErc7715PermissionRevokedFromReceipt } from "../../src/chrome/forceInclusion/receiptAuthorityMirrors";
import { getPendingTxRequestById, type PendingTxRequest } from "../../src/chrome/requests/pendingTxStorage";
import { contracts } from "../../src/chrome/rescue/contracts";
import { sponsoredPlan } from "../../src/chrome/rescue/sponsoredRequests";
import { requestTarget } from "../../src/chrome/rescue/sponsoredTypes";
import { getTxById } from "../../src/chrome/txHistoryStorage";

const source = {
  id: "source",
  type: "privateKey",
  createdAt: 1,
  compromised: true,
  address: "0x1111111111111111111111111111111111111111",
} as const;
const payer = "0x2222222222222222222222222222222222222222";
const delegate = "0x3333333333333333333333333333333333333333";
const typedData = buildErc7710DelegationTypedData({
  chainId: 1,
  delegator: source.address,
  delegate,
  caveats: [],
  salt: zeroHash,
});
const delegation = buildSignedErc7710Delegation({ typedData, caveats: [], salt: zeroHash, signature: "0xab" });
const grant = {
  id: "grant-1",
  accountId: source.id,
  accountType: source.type,
  accountAddress: source.address,
  origin: "https://dapp.example",
  chainId: 1,
  status: "active",
  expiresAt: null,
  permissionType: "native-token-allowance",
  typedData,
  delegation,
  caveats: [],
  request: {
    from: source.address,
    to: delegate,
    chainId: "0x1",
    permission: { data: { allowanceAmount: "0x1" } },
  },
  response: { delegationManager: contracts.DelegationManager },
};

test("sponsorship rebuilds only pinned wallet revocations and mirrors the receipt", async (t) => {
  const storage = createChromeStorageHarness({ local: { accounts: [source], erc7715PermissionGrants: [grant] } });
  t.after(storage.restore);
  t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const { id, method } = JSON.parse(String(init.body));
    assert.ok(method === "eth_getCode" || method === "eth_call");
    const result =
      method === "eth_getCode" ? "0xef0100" + contracts.EIP7702StatelessDeleGatorImpl.slice(2) : zeroHash;
    return Response.json({ jsonrpc: "2.0", id, result });
  });
  const revoke = await handleInitiateErc7715PermissionRevoke({ grantId: grant.id, accountId: source.id });
  assert.ok(revoke.txId, revoke.error);
  const pending = await getPendingTxRequestById(revoke.txId);
  assert.ok(pending);
  const input = {
    sourceId: source.id,
    payerId: "payer",
    chainId: 1,
    remember: false,
    target: requestTarget(pending),
  };
  const plan = await sponsoredPlan(input, source, payer);
  assert.deepEqual(plan.calls, [
    { to: contracts.DelegationManager, value: 0n, data: encodeDisableErc7710Delegation(delegation) },
  ]);
  await assert.rejects(
    sponsoredPlan(
      {
        ...input,
        forward: { recipient: delegate, assets: [{ kind: "native", token: zeroAddress, id: "0", amount: "1" }] },
      },
      source,
      payer,
    ),
    /Only external/,
  );

  const local = storage.stores.local;
  for (const patch of [
    { trustedInternal: undefined },
    { origin: "https://dapp.example" },
    { tabId: 1 },
    { erc7715PermissionRevokeMeta: undefined },
    { erc7715PermissionRevokeMeta: { ...pending.erc7715PermissionRevokeMeta!, delegate: payer } },
    { accountId: "other" },
    { tx: { ...pending.tx, value: "0x1" } },
    { tx: { ...pending.tx, chainId: 56 } },
    { tx: { ...pending.tx, from: payer } },
    { tx: { ...pending.tx, to: delegate } },
    { tx: { ...pending.tx, data: pending.tx.data + "00" } },
  ] satisfies Partial<PendingTxRequest>[]) {
    const altered = { ...pending, ...patch };
    local.pendingTxRequests = [altered];
    await assert.rejects(sponsoredPlan({ ...input, target: requestTarget(altered) }, source, payer));
    await assert.rejects(plan.authorize("send"), /Request changed/);
  }
  local.pendingTxRequests = [pending];
  for (const patch of [
    { status: "revoked" },
    { revokedAt: 1 },
    { expiresAt: 1 },
    { chainId: 56 },
    { accountId: "other" },
    { accountAddress: payer },
    { accountType: "seedPhrase" },
    { response: { delegationManager: payer } },
    { typedData: { ...typedData, domain: { ...typedData.domain, chainId: 56 } } },
    { delegation: { ...delegation, delegator: payer } },
    { delegation: { ...delegation, delegate: payer } },
    { delegation: { ...delegation, salt: "0x02" } },
  ]) {
    local.erc7715PermissionGrants = [{ ...grant, ...patch }];
    await assert.rejects(sponsoredPlan(input, source, payer), /Permission/);
    await assert.rejects(plan.authorize("sign"), /Permission/);
    await assert.rejects(plan.authorize("send"), /Permission/);
  }
  local.erc7715PermissionGrants = [grant];
  await plan.authorize("send");
  // Drive the success mirror directly, without polling a live network.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await plan.complete(zeroHash, true);
  const history = await getTxById(pending.id);
  assert.deepEqual(history?.erc7715PermissionRevokeMeta, pending.erc7715PermissionRevokeMeta);
  assert.equal((await getErc7715PermissionGrantById(grant.id))?.status, "active");
  await markErc7715PermissionRevokedFromReceipt(pending.id);
  assert.equal((await getErc7715PermissionGrantById(grant.id))?.status, "revoked");
});
