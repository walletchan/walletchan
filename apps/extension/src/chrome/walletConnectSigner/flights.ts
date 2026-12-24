import { withStorageLock } from "../storageLock";

export type Flight = {
  kind: "tx" | "sig" | "batchTx";
  id: string;
  accountId: string;
  worker: string;
  started: number;
};

const key = "walletConnectSignerFlights";
const worker = crypto.randomUUID();

async function read(): Promise<Flight[]> {
  const value = (await chrome.storage.local.get(key))[key];
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error("Invalid wallet request records");
  return value;
}

// Only record the correlation before consuming a prompt. Never store message bytes or signatures here.
export async function beginFlight(kind: Flight["kind"], id: string, accountId: string) {
  await withStorageLock("local:" + key, async () => {
    const flights = await read();
    if (flights.some(f => f.kind === kind && f.id === id)) throw new Error("Check the previous wallet request first");
    await chrome.storage.local.set({ [key]: [...flights, { kind, id, accountId, worker, started: Date.now() }] });
  });
}

export async function finishFlight(kind: Flight["kind"], id: string, owner: string = worker) {
  await withStorageLock("local:" + key, async () => {
    const flights = await read();
    const next = flights.filter(f => f.worker !== owner || f.id !== id || f.kind !== kind);
    if (next.length === flights.length) return;
    if (next.length) await chrome.storage.local.set({ [key]: next });
    else await chrome.storage.local.remove(key);
  });
}

export async function interruptedFlights() {
  return (await read()).filter(f => f.worker !== worker && ["tx", "sig", "batchTx"].includes(f.kind));
}
