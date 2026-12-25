import { strict as assert } from "node:assert";
import test, { type TestContext } from "node:test";
import { watchSubmittedTransaction, type SubmittedTransaction } from "../../src/app/submittedTransaction";

const tick = () => new Promise<void>(resolve => setImmediate(resolve));
function harness(t: TestContext, target: SubmittedTransaction) {
  const records = new Map<string, {id:string}>();
  const seen: (string | null)[] = [];
  const listeners = new Set<(message:object)=>void>();
  const previous = globalThis.chrome;
  Object.assign(globalThis, { chrome: { runtime: {
    sendMessage: async ({txId}: {txId:string}) => records.get(txId),
    onMessage: {
      addListener: (fn: (message:object)=>void) => listeners.add(fn),
      removeListener: (fn: (message:object)=>void) => listeners.delete(fn),
    },
  } } });
  const close = watchSubmittedTransaction(target, tx => seen.push(tx?.id ?? null));
  t.after(() => { close(); globalThis.chrome = previous; });
  function add(id:string, changedKeys?:string[]) {
    records.set(id,{id});
    for (const listener of listeners) listener({type:"txHistoryUpdated",txId:id,changedKeys});
  }
  return {add,seen,close,records,listeners};
}

test("waits for the exact history item, including a write during the first read", async t => {
  const h = harness(t,{id:"tx"});
  h.add("tx:0");
  h.add("other");
  await tick();
  assert.deepEqual(h.seen,[]);
  h.add("tx");
  h.add("other");
  await tick();
  assert.deepEqual(h.seen,["tx"]);
  assert.equal(h.listeners.size,0);
});

test("an older read cannot overwrite a newer transaction after Back or lock", async t => {
  const h = harness(t,{id:"tx"});
  h.add("tx");
  h.close();
  await tick();
  assert.deepEqual(h.seen,[]);
  assert.equal(h.listeners.size,0);
});

test("only legacy batches can resolve their first child", async t => {
  const h = harness(t,{id:"bundle",batch:true});
  h.add("bundle:0");
  await tick();
  assert.deepEqual(h.seen,["bundle:0"]);
});

test("a draft retry ignores earlier attempt updates and opens a fresh insert before RPC completion", async t => {
  const h = harness(t,{id:"draft",submission:new Promise(()=>{})});
  h.add("draft:old",["status"]);
  h.add("draft-2:new");
  await tick();
  assert.deepEqual(h.seen,[]);
  h.add("draft:new");
  await tick();
  assert.deepEqual(h.seen,["draft:new"]);
});

test("a worker result recovers a missed insertion by ID", async t => {
  const h = harness(t,{id:"draft",submission:Promise.resolve({success:true,txIds:["draft:exact"]})});
  h.records.set("draft:exact",{id:"draft:exact"});
  await tick();
  assert.deepEqual(h.seen,["draft:exact"]);
});

test("a failed handoff without a record goes back to Activity", async t => {
  const h = harness(t,{id:"draft",submission:Promise.resolve({success:false})});
  await tick();
  assert.deepEqual(h.seen,[null]);
});

test("late history after the Activity fallback cannot reopen details", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const h = harness(t, { id: "missing" });
  await tick();
  t.mock.timers.tick(15_000);
  assert.deepEqual(h.seen, [null]);
  assert.equal(h.listeners.size, 0);
  h.add("missing");
  await tick();
  assert.deepEqual(h.seen, [null]);
});

test("a mismatched result never opens a different draft", async t => {
  const h = harness(t, { id: "draft", submission: Promise.resolve({ success: true, txIds: ["draft2:other"] }) });
  h.records.set("draft2:other", { id: "draft2:other" });
  await tick();
  assert.deepEqual(h.seen, [null]);
});

test("a token-fee batch can use the exact draft ID", async t => {
  const h = harness(t, { id: "draft", submission: Promise.resolve({ success: true, txIds: ["draft"] }) });
  h.records.set("draft", { id: "draft" });
  await tick();
  assert.deepEqual(h.seen, ["draft"]);
});
