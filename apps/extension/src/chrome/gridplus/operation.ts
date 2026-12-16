/** One active upstream call. Cancellation suppresses results, not device prompts. */
export function createGridPlusOperationRunner(timeoutMs = 180_000) {
  let active: { id: string; cancelled: boolean; effectStarted: boolean; reject: (error: Error) => void } | null = null;
  return {
    invalidate() {
      if (!active || active.effectStarted) return;
      active.cancelled = true;
      active.reject(new Error("Wallet signing session ended."));
    },
    cancel(id: string) {
      if (!active || active.id !== id || active.effectStarted) return false;
      active.cancelled = true;
      active.reject(new Error("Gridplus operation cancelled. Any device prompt may remain open."));
      return true;
    },
    async run<T>(id: string, work: (check: (() => void) & { beginEffect: () => void }) => Promise<T>): Promise<T> {
      if (!/^[a-zA-Z0-9-]{1,128}$/.test(id)) throw new Error("Invalid GridPlus operation.");
      if (active) throw new Error("Another Gridplus operation is still in progress.");
      let reject!: (error: Error) => void;
      const cancelled = new Promise<never>((_resolve, fail) => { reject = fail; });
      const current = { id, cancelled: false, effectStarted: false, reject };
      active = current;
      const timer = setTimeout(() => {
        current.cancelled = true;
        reject(new Error("Gridplus operation expired. Review and try again."));
      }, timeoutMs);
      const check = Object.assign(() => {
        if (current.cancelled) throw new Error("Gridplus operation cancelled or expired. Review and try again.");
      }, { beginEffect() { check(); current.effectStarted = true; clearTimeout(timer); } });
      const upstream = Promise.resolve().then(async () => {
        const result = await work(check);
        check();
        return result;
      }).finally(() => { clearTimeout(timer); if (active === current) active = null; });
      return Promise.race([upstream, cancelled]);
    },
  };
}
export const gridPlusOperations = createGridPlusOperationRunner();
