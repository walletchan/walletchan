import { updateSafeProposal } from "../safe/proposalRepository";
import { notifyTxHistoryUpdated, TX_HISTORY_LOCK_KEY } from "./notifications";
import { readHistoryTransaction, updateHistoryTransaction } from "./database";
import { getSessionItems, setSessionItems } from "../session/storage";
import { withStorageLock } from "../storageLock";

const KEY = "pendingTransactionNotes";
type Draft = { id: string; note: string };

function normalizeNote(value: unknown) {
  if (typeof value !== "string" || value.length > 2000) throw Error("Invalid note");
  return value.trim();
}

async function drafts(): Promise<Draft[]> {
  return (await getSessionItems<Draft[]>(KEY))[KEY] ?? [];
}

function saveRequestNote(id: string, note: string) {
  return withStorageLock(KEY, async () => {
    const entries = (await drafts()).filter(entry => entry.id !== id);
    // A cleared child overrides the parent note on a split request.
    if (note || /:split:\d+$/.test(id)) entries.push({ id, note });
    await setSessionItems({ [KEY]: entries.slice(-100) });
  });
}

// Split requests can be annotated individually after leaving the batch review.
export async function initialHistoryNote(id: string) {
  const entries = await drafts();
  const parent = id.replace(/:split:\d+$/, "");
  return entries.find(entry => entry.id === id)?.note ??
    entries.find(entry => entry.id === parent)?.note;
}

export async function transactionNote(id: string, target: "request" | "history" | "safe", value?: unknown) {
  if (typeof id !== "string" || !id) throw Error("Missing transaction");
  if (value === undefined && target === "request") return (await initialHistoryNote(id)) ?? "";
  const note = normalizeNote(value);
  if (target === "safe") {
    await updateSafeProposal(id, proposal => ({ ...proposal, note: note || undefined }));
  } else if (target === "request") {
    await saveRequestNote(id, note);
  } else {
    await withStorageLock(TX_HISTORY_LOCK_KEY, async () => {
      const updated = await updateHistoryTransaction(id, { note: note || undefined });
      if (!updated) throw Error("Transaction no longer available");
      notifyTxHistoryUpdated(updated, ["note"]);
    });
  }
  return note;
}
