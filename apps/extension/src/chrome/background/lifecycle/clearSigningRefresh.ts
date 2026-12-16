const ALARM = "walletchan-clear-signing-refresh-v1";

// A signing request may wake the service worker. Only an independent alarm can
// initiate a download. The store enforces the daily interval across restarts.
export function registerClearSigningRefresh(
  alarms: Pick<typeof chrome.alarms, "get" | "create" | "onAlarm"> | undefined,
  refresh: () => Promise<void>,
) {
  if (!alarms) return;
  try {
    alarms.onAlarm.addListener(alarm => {
      if (alarm.name === ALARM) void refresh().catch(() => {});
    });
    void alarms.get(ALARM).then(current => {
      if (!current) return alarms.create(ALARM, {
        delayInMinutes: 5 + Math.random() * 5,
        periodInMinutes: 60,
      });
    }).catch(() => {});
  } catch {
    // Unavailable alarms must never interfere with wallet startup.
  }
}
