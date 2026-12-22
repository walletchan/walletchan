import assert from "node:assert/strict";
import test from "node:test";
import { encodeFunctionData, encodePacked, toHex, zeroAddress, zeroHash, type Hex } from "viem";
import { encodeBatchCalls } from "../../src/chrome/batch/batchTxEncoding";
import { deriveNativeDelta } from "../../src/chrome/history/nativeDelta";
import { isHistoryOuterGasPayer } from "../../src/chrome/history/nativeGasPayerPolicy";
import { compactHistoryTransaction } from "../../src/chrome/history/recordCodec";
import { sponsoredCalldata } from "../../src/chrome/history/sponsoredCalldata";
import type { AssetChangeRecord, CompletedTransaction } from "../../src/chrome/history/types";
import { contracts } from "../../src/chrome/rescue/contracts";
import { redemptionAbi, transfer } from "../../src/chrome/rescue/envelope";
import { sponsoredHistoryMeta } from "../../src/chrome/rescue/history";
import { forwardingPresentation } from "../../src/components/Activity/rescuePresentation";
import { rescueDetails } from "../../src/components/TransactionDetails/rescueTransfers";
import { canPrepareTransactionReplacement } from "../../src/components/TransactionDetails/transactionReplacementModel";

const address = (byte: string) => `0x${byte.repeat(20)}` as const;
const source = address("aa"), payer = address("bb"), recipient = address("cc"), target = address("dd");
const coin = { kind: "erc20", token: address("12"), amount: "500000", id: "0" } as const;
const nft = { kind: "erc721", token: address("34"), amount: "1", id: "0" } as const;
const pass = { kind: "erc1155", token: address("56"), amount: "7", id: String(2n ** 230n) } as const;
const native = { kind: "native", token: zeroAddress, amount: "100", id: "0" } as const;
const forwarding = { recipient, assets: [coin, nft, pass, native] };
const original = { to: target, data: "0x12345678", value: "0x0" } as const;
const entry: CompletedTransaction = {
  id: "request", accountId: "owner", accountType: "privateKey", origin: "https://app.example",
  favicon: null, createdAt: 1, chainId: 1, chainName: "Ethereum", functionName: "withdraw",
  tx: { from: source, ...original, chainId: 1 }, status: "success", txHash: zeroHash,
  sponsoredMeta: sponsoredHistoryMeta(payer, original.data, forwarding),
};
const out = { token: coin.token, direction: "out", counterparty: recipient, amountWei: coin.amount } as const;
const art = { token: nft.token, direction: "out", standard: nft.kind, tokenId: nft.id,
  counterparty: recipient, amount: nft.amount } as const;
const changes: AssetChangeRecord = {
  blockNumber: "123", nativeDelta: "-100", erc20Transfers: [out], nftTransfers: [
    art, { ...art, standard: pass.kind, token: pass.token, tokenId: pass.id, amount: pass.amount },
  ],
};

test("the dapp entry owns the forwarding summary but never the outer gas or nonce", () => {
  const { transaction } = compactHistoryTransaction({ ...entry, assetChanges: {
    ...changes, erc20Transfers: [{ ...out, symbol: "US\u202eDC", decimals: 6, logoUrl: "https://example.com" }],
  } });
  assert.equal(transaction.ownerAddress, source);
  assert.equal(transaction.tx.data, undefined);
  assert.equal(transaction.functionName, "withdraw");
  assert.equal(transaction.origin, entry.origin);
  assert.equal(transaction.sponsoredMeta?.payer, payer);
  assert.deepEqual(transaction.sponsoredMeta?.forwarding?.assets[0], { ...coin, symbol: "USDC", decimals: 6 });
  assert.equal(forwardingPresentation(transaction)?.summary, "USDC, ERC-721 +2");
  assert.equal(forwardingPresentation(transaction)?.label, "Forwarded");
  assert.equal(canPrepareTransactionReplacement(transaction), false);
  assert.equal(deriveNativeDelta({ currentBalance: 1n, previousBalance: 1n,
    receipt: { gasUsed: 20n, effectiveGasPrice: 3n }, payerForGas: isHistoryOuterGasPayer(transaction) }), undefined);
  assert.equal(isHistoryOuterGasPayer({ tx: entry.tx }), true);
  assert.equal(forwardingPresentation({ ...entry, sponsoredMeta: sponsoredHistoryMeta(payer, "0x") }), null);
});

test("only exact outgoing matches are grouped once, preserving the dapp's own transfers", () => {
  assert.equal(rescueDetails(entry, changes).changes, undefined);
  const other = [out, { ...out, direction: "in" as const }, { ...out, counterparty: target }, { ...out, amountWei: "1" }];
  const nfts = [{ ...art, direction: "in" as const }, { ...art, tokenId: "1" }, { ...art, counterparty: target }];
  const observed = {
    ...changes, nativeDelta: "20", erc20Transfers: [...other, { ...out, logoUrl: "coin.png" }],
    nftTransfers: [...nfts, ...changes.nftTransfers!],
  };
  const snapshot = structuredClone(observed);
  const details = rescueDetails(entry, observed);
  assert.equal(details.summary?.title, "Forwarded tokens");
  assert.equal(details.summary?.recipient, recipient);
  assert.equal(details.summary?.payer, payer);
  assert.equal(details.summary?.assets.length, 4);
  assert.equal(details.summary?.assets[2].id, pass.id);
  assert.deepEqual(details.summary?.assets[0], { ...coin, logoUrl: "coin.png", symbol: undefined, decimals: undefined });
  assert.deepEqual(details.changes, { ...observed, erc20Transfers: other, nftTransfers: nfts });
  assert.deepEqual(observed, snapshot);
  assert.equal(rescueDetails(entry).summary?.assets.length, 4);
});

test("pending and failed forwards never display as completed", () => {
  for (const status of ["failed", "dropped", "pending"] as const) {
    const tx = { ...entry, status };
    assert.equal(forwardingPresentation(tx)?.label, status === "pending" ? "Forwarding" : "Not forwarded");
    assert.equal(rescueDetails(tx, changes).summary?.title, status === "pending" ? "Tokens to forward" : "Not forwarded");
    assert.equal(rescueDetails(tx, changes).changes, changes);
  }
});

for (const batch of [false, true]) test("recover only verified original " + (batch ? "batch" : "call"), () => {
  const calls = batch ? [original, { ...original, data: "0x87654321" as const }] : [original];
  const request = batch ? encodeBatchCalls(calls, source) : original;
  const { transaction } = compactHistoryTransaction({
    ...entry, tx: { ...entry.tx, ...request }, sponsoredMeta: sponsoredHistoryMeta(payer, request.data, forwarding),
  });
  function remote(dest = recipient, data: Hex = original.data) {
    const tail = forwarding.assets.map(a => transfer(source, dest, a)).map(c => ({ ...c, value: toHex(c.value) }));
    const wrapped = encodeBatchCalls([{ ...original, data }, ...calls.slice(1), ...tail], source);
    const execution = encodePacked(["address", "uint256", "bytes"], [source, 0n, wrapped.data as Hex]);
    return { from: payer, to: contracts.DelegationManager, input: encodeFunctionData({
      abi: redemptionAbi, functionName: "redeemDelegations", args: [["0x"], [zeroHash], [execution]],
    }) };
  }
  assert.equal(sponsoredCalldata(transaction, remote()), request.data);
  assert.equal(sponsoredCalldata(transaction, remote(target)), null);
  assert.equal(sponsoredCalldata(transaction, remote(recipient, "0x00000001")), null);
  assert.equal(sponsoredCalldata(transaction, { ...remote(), from: source }), null);
  assert.equal(sponsoredCalldata(transaction, { ...remote(), to: source }), null);
});
