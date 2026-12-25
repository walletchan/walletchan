import assert from "node:assert/strict";
import test from "node:test";
import type { Account } from "../../src/chrome/types";
import { fundingGroup, fundingSections, members, membershipChanges, uniqueSigners } from "../../src/components/GasTank/members";
import { namedTanks } from "../../src/chrome/gasTank/registry";

const a = "0x" + "ab".repeat(20);
const b = "0x" + "23".repeat(20);
const accounts = [
  {id:"a", address:a.toUpperCase(), type:"privateKey"},
  {id:"duplicate", address:a, type:"seedPhrase"},
  {id:"b", address:b, type:"ledger"},
  {id:"watch", address:"0x"+"34".repeat(20), type:"impersonator"},
  {id:"unsafe", address:"0x"+"45".repeat(20), type:"privateKey", compromised:true},
] as Account[];
const one = { group:"s", index:0 };
const two = { group:"s", index:1 };
const registry = { entries:[two], grants:{[a]:{...one,revision:"x"}, [b]:{...two,revision:"y"}} };

test("membership is address-based and saving an empty tank preserves other grants", () => {
  assert.deepEqual(uniqueSigners(accounts).map(x => x.id), ["a","b"]);
  assert.deepEqual(members(accounts, one, registry), [accounts[0]]);
  assert.deepEqual(membershipChanges(accounts, one, registry, [a]), []);
  assert.deepEqual(membershipChanges(accounts, one, registry, []), [{accountId:"a",address:a,tank:null}]);
  assert.deepEqual(membershipChanges(accounts, one, registry, [a,b]), [{accountId:"b",address:b,tank:one}]);
});

test("implicit seed tanks keep distinct names when another tank is added", () => {
  const tanks = namedTanks([{id:"s"},{id:"t"}],{entries:[{...two,name:"Gas Tank 3"}]});
  assert.deepEqual(tanks.map(t => t.name), ["Gas Tank 1","Gas Tank 3","Gas Tank 2"]);
});

test("funding defaults to the first eligible member and groups the filtered accounts in wallet order", () => {
  const group = fundingGroup(accounts, two, registry);
  assert.equal(group.first?.id, "b");
  assert.equal(group.has(a), false);
  assert.equal(group.has(b), true);
  assert.equal(group.signer(a)?.id, "a");
  const rows = fundingSections(accounts, group, "dot");
  assert.deepEqual(rows.map(row => row.label), ["In this Gas Tank", "Other accounts"]);
  assert.deepEqual(rows.map(row => row.marker), ["dot", undefined]);
  assert.deepEqual(rows[0].accounts, [accounts[2]]);
  assert.deepEqual(rows[1].accounts, accounts.filter(x => x.id !== "b"));
  assert.equal(fundingSections([accounts[2]], group, "dot").length, 1);
  assert.deepEqual(fundingSections([], group, "dot"), []);
});

test("empty groups never pick a fallback and external or ineligible addresses cannot be added", () => {
  const group = fundingGroup(accounts, one, {entries:[]});
  assert.equal(group.first, undefined);
  assert.equal(fundingSections(accounts, group, "dot")[0].label, "Other accounts");
  for (const address of [accounts[3].address, accounts[4].address, "0x" + "65".repeat(20)]) {
    assert.equal(group.has(address), false);
    assert.equal(group.signer(address), undefined);
  }
  assert.equal(fundingGroup(accounts, one, registry).has(a.toUpperCase()), true);
});
