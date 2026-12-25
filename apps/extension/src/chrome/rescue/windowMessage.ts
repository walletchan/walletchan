export function rescueWindowMessage(retryAt: number) {
  const seconds = Math.ceil((retryAt - Date.now()) / 1000);
  return seconds > 0
    ? `Rescue submission window is still open. Try after ${seconds} ${seconds === 1 ? "second" : "seconds"}.`
    : "";
}
