import assert from "node:assert/strict";
import test from "node:test";
import { zeroAddress } from "viem";
import { compactHistoryTransaction } from "../../src/chrome/history/recordCodec";
import { isHistoryOuterGasPayer } from "../../src/chrome/history/nativeGasPayerPolicy";
import { guidedRescueEntry, rescueHistoryMeta } from "../../src/chrome/rescue/history";
import type { Review } from "../../src/chrome/rescue/policy";
import { getActivityPresentation } from "../../src/components/Activity/activityModel";
import { canPrepareTransactionReplacement } from "../../src/components/TransactionDetails/transactionReplacementModel";
import { unobservedRescueAssets, withRescueTokenHints } from "../../src/components/TransactionDetails/rescueTransfers";

const address = (byte: string) => `0x${byte.repeat(20)}` as const;
const hash = `0x${"12".repeat(32)}` as const;
const native = { kind: "native", token: zeroAddress, id: "0", amount: "1000000000000000000" } as const;
const usdc = { kind: "erc20", token: address("ab"), id: "0", amount: "1250000" } as const;
const nft = { kind: "erc1155", token: address("cd"), id: String(2n ** 230n), amount: "7" } as const;
const unique = { kind: "erc721", token: address("ef"), id: "42", amount: "1" } as const;
const review: Review = {
  id: "review", sourceId: "owner", source: address("aa"), payer: address("bb"), payerId: "payer",
  chainId: 8453, recipient: address("cc"), remember: true, contractRecipient: false, delegate: "",
  expires: 123, assets: [native, usdc, nft, unique], gas: "1", maxFee: "1", maxCost: "1", tip: "1",
};
const hint = { ...usdc, amount: "999", symbol: "US\u202eDC", decimals: 6, logoUrl: "https://example.com/secret" };
const meta = rescueHistoryMeta(review, [unique, nft, hint, native]);
const entry = guidedRescueEntry(review, meta, hash, false);

test("one durable rescue per chain and hash belongs to the source without the payer's gas or nonce", () => {
  const { transaction } = compactHistoryTransaction(entry);
  assert.equal(transaction.ownerAddress, review.source);
  assert.equal(transaction.accountId, "owner");
  assert.equal(transaction.status, "pending");
  assert.equal(transaction.broadcastUncertain, true);
  assert.equal(isHistoryOuterGasPayer(transaction), false);
  assert.equal(canPrepareTransactionReplacement({ ...entry, accountType: "privateKey" }), false);
  assert.equal(transaction.tx.nonce, undefined);
  assert.equal(transaction.tx.data, undefined);
  assert.deepEqual(transaction.rescueMeta, {
    recipient: review.recipient, payer: review.payer,
    assets: [native, { ...usdc, symbol: "USDC", decimals: 6 }, nft, unique],
  });
  const accepted = guidedRescueEntry(review, meta, hash, true);
  assert.equal(accepted.id, entry.id);
  assert.equal(accepted.status, "pending");
  assert.equal(accepted.broadcastUncertain, false);
  assert.notEqual(guidedRescueEntry({ ...review, chainId: 1 }, meta, hash, true).id, entry.id);
  assert.notEqual(guidedRescueEntry(review, meta, `0x${"aa".repeat(32)}`, true).id, entry.id);
});

test("Activity labels native, fungible, NFT and mixed rescues without implying receipt success", () => {
  const present = (assets: typeof meta.assets) =>
    getActivityPresentation({ ...entry, rescueMeta: { ...meta, assets } });
  assert.equal(present([native]).value, "1 ETH");
  assert.equal(present([meta.assets[1]]).value, "1.25 USDC");
  assert.equal(present([nft]).value, "1 NFT");
  assert.equal(present(meta.assets).context, "Base · ETH +3");
  assert.equal(present(meta.assets).value, "4 assets");
  assert.equal(getActivityPresentation({ ...entry, status: "failed" }).intent, "Rescue funds");
  const invalid = rescueHistoryMeta(review, [{ ...usdc, symbol: "x".repeat(50), decimals: 256 }]);
  assert.equal(invalid.assets[1].symbol?.length, 24);
  assert.equal(invalid.assets[1].decimals, undefined);
});

test("receipt rows supersede only observed outflows, preserving missing assets and token IDs", () => {
  assert.deepEqual(unobservedRescueAssets(meta), meta.assets);
  const out = { direction: "out" as const, counterparty: review.recipient };
  const changes = withRescueTokenHints({
    blockNumber: "10", nativeDelta: "-1000000000000000000",
    erc20Transfers: [{ ...out, token: usdc.token, amountWei: usdc.amount }],
    nftTransfers: [
      { ...out, standard: nft.kind, token: nft.token, tokenId: "2", amount: nft.amount },
      { ...out, standard: unique.kind, token: unique.token, tokenId: unique.id, amount: "1", direction: "in" },
    ],
  }, meta)!;
  assert.equal(changes.erc20Transfers[0].decimals, 6);
  assert.deepEqual(unobservedRescueAssets(meta, changes), [nft, unique]);
  changes.nftTransfers![0].tokenId = nft.id;
  changes.nftTransfers![1].direction = "out";
  assert.deepEqual(unobservedRescueAssets(meta, changes), []);
});
