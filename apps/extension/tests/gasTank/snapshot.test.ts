import assert from "node:assert/strict";
import test from "node:test";
import { HDNodeWallet } from "ethers";
import { deriveGasTankAddress } from "../../src/chrome/gasTank/identity";
import { gasTankSnapshot, resolveTank } from "../../src/chrome/gasTank/snapshot";
import { deriveBunkerChainOwner } from "../../src/chrome/safeBunker/chainOwnerDerivation";

const phrase = "abandon ".repeat(11) + "about";
const address = "0x6564dC6dD4d02A0Dd13bE03E9C9AFE4442a9762F";
test("recoverable tank derivation, independent of normal and Bunker owners", () => {
  assert.equal(deriveGasTankAddress(phrase), address);
  assert.equal(HDNodeWallet.fromPhrase(phrase, "", "m/44'/60'/1195463508'/1'/0'").address, address);
  assert.notEqual(HDNodeWallet.fromPhrase(phrase).address, address);
  assert.notEqual(deriveBunkerChainOwner(phrase, 8453, 0), address.toLowerCase());
  assert.notEqual(deriveGasTankAddress("test ".repeat(11) + "junk"), address);
  assert.throws(() => deriveGasTankAddress("abandon ".repeat(12).trim()));
});

function fixture() {
  const state = { current: "a", master: true, group: "seed", type: "seedPhrase",
    compromised: false, backupPending: false, decryptions: 0, reads: 0 };
  const deps = {
    readRegistry: async () => ({active:{group:"seed",index:0},entries:[]}),
    getActiveAccountId: async () => state.current,
    getAccountById: async () => ({ type: state.type, seedGroupId: state.group, compromised: state.compromised }),
    getSeedGroups: async () => [{ id: state.group, backupPending: state.backupPending }],
    resolveMasterMnemonicAccess: async () => ({ success: state.master, authEpoch: "epoch" }),
    assertCurrentMasterAuthorization(epoch: string) {
      assert.equal(epoch, "epoch");
      if (!state.master) throw new Error("Locked");
    },
    getMnemonic: async (id: string) => {
      assert.equal(id, "seed");
      state.decryptions++;
      return phrase;
    },
    readTankUsdc: async (owner: string) => {
      assert.equal(owner, address);
      state.reads++;
      return 9007199254740993n;
    },
  };
  return { state, deps, run: () => gasTankSnapshot("a", deps as unknown as Parameters<typeof gasTankSnapshot>[1]) };
}

test("returns only the exact six-decimal base units", async () => {
  assert.deepEqual(await fixture().run(), { success: true, balance: "9007199254740993" });
});

test("rejects unavailable or ineligible sources before decryption and RPC", async () => {
  for (const change of [{ master: false }, { compromised: true },
    ...["bankr", "impersonator", "safe", "safeBunker"].map(type => ({ type }))]) {
    const { state, run } = fixture();
    Object.assign(state, change);
    await assert.rejects(run());
    assert.equal(state.decryptions, 0);
    assert.equal(state.reads, 0);
  }
});

test("lock during decryption prevents RPC", async () => {
  const { state, deps, run } = fixture();
  deps.getMnemonic = async () => { state.master = false; return phrase; };
  await assert.rejects(run(), /Locked/);
  assert.equal(state.reads, 0);
});

test("lock, removal or compromise during RPC invalidates the result", async () => {
  for (const change of [{ master: false }, { compromised:true }, { group: "other" }, { compromised: true }]) {
    const { state, deps, run } = fixture();
    deps.readTankUsdc = async () => { Object.assign(state, change); return 1n; };
    await assert.rejects(run());
  }
});

test("switching during a Home read preserves a single shared balance lookup",async()=>{
  const {state,deps,run}=fixture();
  const read=deps.readTankUsdc;
  deps.readTankUsdc=async owner=>{ state.current="b"; return read(owner); };
  assert.equal((await run()).balance,"9007199254740993");
  assert.equal(state.reads,1);
});

test("local signers share the selected seed across account switches and backup changes",async()=>{
  const {state,deps}=fixture();
  state.current="other";
  state.group="second";
  let pending=true;
  deps.getSeedGroups=async()=>["pending","seed","second"].map((id,createdAt)=>({
    id, createdAt, backupPending:id==="pending" && pending,
  }));
  await assert.rejects(resolveTank("a",deps as never),/Seed changed/);
  const registry = await deps.readRegistry();
  deps.readRegistry = async () => ({...registry,verifiedGroups:["pending","seed","second"]});
  for (state.type of ["seedPhrase","privateKey","ledger","trezor","gridplus","keycardShell"]) {
    const tank=await resolveTank("a",deps as never);
    assert.equal(tank.group,"seed");
    assert.equal(tank.address,address);
    assert.equal(tank.accountId,"a");
    pending=false;
  }
});
