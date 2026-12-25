// Worker-local coordination only. Never cache a receipt across detail visits.
const extractions = new Map<string, Promise<void>>();
const repairs = new Set<string>();

function key(id: string, chainId: number, hash: string) {
  return JSON.stringify([id, chainId, hash.toLowerCase()]);
}

export function trackSettledExtraction(id: string, chainId: number, hash: string, work: Promise<void>) {
  const target = key(id, chainId, hash);
  extractions.set(target, work);
  const clear = () => {
    if (extractions.get(target) === work) extractions.delete(target);
  };
  void work.then(clear, clear);
}

export function runHistoryRepair(
  id: string, chainId: number, hash: string, repair: (joined: boolean) => Promise<void>,
): boolean {
  const target = key(id, chainId, hash);
  if (repairs.has(target)) return false;
  repairs.add(target);
  const pending = extractions.get(target);
  void (async () => {
    try {
      if (pending) await pending.catch(() => undefined);
      await repair(!!pending);
    } catch (error) {
      console.warn("[receipt] Could not repair transaction history", error);
    } finally {
      repairs.delete(target);
    }
  })();
  return true;
}
