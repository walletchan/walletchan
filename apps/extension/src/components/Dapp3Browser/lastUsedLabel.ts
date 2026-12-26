export function lastUsedLabel(timestamp: number): string {
  const elapsed = Math.max(0, Date.now() - timestamp);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (elapsed < minute) return "Used just now";
  if (elapsed < hour) return `Used ${Math.floor(elapsed / minute)}m ago`;
  if (elapsed < day) return `Used ${Math.floor(elapsed / hour)}h ago`;
  if (elapsed < 7 * day) return `Used ${Math.floor(elapsed / day)}d ago`;
  return `Used ${new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year:
      new Date(timestamp).getFullYear() === new Date().getFullYear()
        ? undefined
        : "numeric",
  }).format(new Date(timestamp))}`;
}
