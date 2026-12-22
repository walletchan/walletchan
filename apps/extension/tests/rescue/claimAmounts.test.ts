import assert from "node:assert/strict";
import test from "node:test";
import { zeroAddress } from "viem";
import type { AssetChange, SimulationResult } from "../../src/chrome/txSimulation";
import { incomingClaims, selectedClaims } from "../../src/components/Rescue/claimAmounts";

const token = "0x1111111111111111111111111111111111111111";
const change: AssetChange = {
  address: token, symbol: "TEST", name: "Test", decimals: 18, rawDelta: "1",
  direction: "in", formattedAmount: "<0.000001", valueUsd: null,
};
const result: SimulationResult = {
  txSuccess: true, simulationFailed: false, tokenChanges: [change],
  nativeChange: { ...change, address: "native", symbol: "ETH", rawDelta: "123456789123456789", formattedAmount: "0.123457" },
  approvalChanges: [], approvalDetectionIncomplete: false, metadataComplete: false,
};

test("claim forwarding preserves exact incoming amounts regardless of preview rounding", () => {
  const claims = incomingClaims(result);
  assert.deepEqual(claims.map(c => c.amount), ["0.123456789123456789", "0.000000000000000001"]);
  assert.deepEqual(selectedClaims(claims, {}), [
    { kind: "native", token: zeroAddress, amount: "123456789123456789", id: "0" },
    { kind: "erc20", token, amount: "1", id: "0" },
  ]);
  const edits = { [claims[1].key]: { excluded: true }, [claims[0].key]: { amount: "0.1" } };
  const refreshed = incomingClaims({ ...result, tokenChanges: [{ ...change, logoUrl: "test" }] });
  assert.deepEqual(selectedClaims(refreshed, edits), [
    { kind: "native", token: zeroAddress, amount: "100000000000000000", id: "0" },
  ]);
  assert.equal(selectedClaims(claims, { [claims[1].key]: { amount: "0.0000000000000000001" } }), null);
  assert.equal(selectedClaims(claims, { [claims[1].key]: { amount: "" } }), null);
});

test("unavailable previews, reverts, approvals, malformed NFTs and outflows never preselect a transfer", () => {
  for (const preview of [null, { ...result, txSuccess: false }, { ...result, simulationFailed: true }])
    assert.deepEqual(incomingClaims(preview), []);
  assert.deepEqual(incomingClaims({ ...result, nativeChange: null, tokenChanges: [
    { ...change, direction: "out" },
    { ...change, simulatedDeployment: true },
    { ...change, nft: { standard: "erc721", tokenId: "2", amount: "1" } },
    { ...change, nft: { standard: "erc1155", tokenId: "1", amount: "3" } },
    { ...change, address: zeroAddress },
    { ...change, address: "native" },
    { ...change, rawDelta: "-2" },
    { ...change, rawDelta: "0" },
    { ...change, rawDelta: String(2n ** 256n) },
    { ...change, decimals: -1 },
  ] }), []);
});

const collection = "0x2222222222222222222222222222222222222222";
const edition = "0x3333333333333333333333333333333333333333";
function nft(tokenId: string | null, amount = "1", standard: "erc721" | "erc1155" = "erc721"): AssetChange {
  return { ...change, address: standard === "erc721" ? collection : edition, decimals: 0, rawDelta: amount,
    nft: { standard, tokenId, amount } };
}

test("mixed receipts keep each collectible ID distinct and constrain edition quantities", () => {
  const max = String((1n << 256n) - 1n);
  const claims = incomingClaims({ ...result, tokenChanges: [
    change, nft("0"), nft(max), nft("7", "3", "erc1155"), nft("7", "1", "erc1155"),
    { ...nft("4"), direction: "out" }, nft("01"), nft(String(1n << 256n)), nft("1", "2"),
  ] });
  assert.equal(claims.length, 5);
  assert.deepEqual(selectedClaims(claims, {})?.slice(2), [
    { kind: "erc721", token: collection, amount: "1", id: "0" },
    { kind: "erc721", token: collection, amount: "1", id: max },
    { kind: "erc1155", token: edition, amount: "4", id: "7" },
  ]);
  assert.deepEqual(selectedClaims(claims, {
    [claims[2].key]: { excluded: true }, [claims[4].key]: { amount: "2" },
  })?.slice(2), [
    { kind: "erc721", token: collection, amount: "1", id: max },
    { kind: "erc1155", token: edition, amount: "2", id: "7" },
  ]);
  for (const amount of ["", "0", "1.1", "5", "-1"])
    assert.equal(selectedClaims(claims, { [claims[4].key]: { amount } }), null);
});

test("collection counts require the missing IDs without assuming zero or duplicating known receipts", () => {
  const claims = incomingClaims({ ...result, nativeChange: null, tokenChanges: [nft(null, "3"), nft("8")] });
  const key = claims[0].key;
  assert.equal(selectedClaims(claims, {}), null);
  for (const ids of ["1", "0,8", "1,1", "x,3", "0,1,2"])
    assert.equal(selectedClaims(claims, { [key]: { ids } }), null);
  assert.deepEqual(selectedClaims(claims, { [key]: { ids: "0, 1" } })?.map(a => a.id), ["0", "1", "8"]);
  assert.deepEqual(selectedClaims(claims, { [key]: { excluded: true } })?.map(a => a.id), ["8"]);
});
