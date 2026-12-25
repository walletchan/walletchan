import { REFILL_ALARM_MINUTES, REFILL_PREFIX, WITHDRAWAL_ALARM } from "../../gasTank/refillKey";
import { observations } from "../../gasTank/refillJournal";

function resume(name:string) {
  if (name === WITHDRAWAL_ALARM)
    void import("../../feePayment/recovery").then(m => m.resumePendingFeePaymentOperations(true)).catch(() => {});
  if (name.startsWith(REFILL_PREFIX))
    void import("../../gasTank/refillJob").then(m => m.recoverRefill(name)).catch(() => {});
}

export async function resumeRefills(alarms = chrome.alarms) {
  if (!alarms?.getAll) return;
  const [entries, jobs] = await Promise.all([alarms.getAll(), observations()]);
  const names = new Set(entries.map(entry => entry.name));
  for (const name of Object.keys(jobs)) {
    if (!name.startsWith(REFILL_PREFIX) || names.has(name)) continue;
    await alarms.create(name,{ periodInMinutes: REFILL_ALARM_MINUTES });
    names.add(name);
  }
  names.forEach(resume);
}

export function registerRefillRecovery(alarms: typeof chrome.alarms | undefined) {
  if (!alarms?.onAlarm) return;
  alarms.onAlarm.addListener(alarm => resume(alarm.name));
  void resumeRefills(alarms).catch(() => {});
}
