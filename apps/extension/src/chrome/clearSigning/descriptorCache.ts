export const CLEAR_SIGNING_ENABLED_KEY = "cs:enabled";
export const CLEAR_SIGNING_CACHE_PREFIX = "cs:desc:";

// Older releases keep per-contract records. Preserve explicit opt-out cleanup.
export async function handleInvalidateClearSigningCache(): Promise<{
  cleared: number;
}> {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((key) =>
    key.startsWith(CLEAR_SIGNING_CACHE_PREFIX),
  );
  if (keys.length > 0) await chrome.storage.local.remove(keys);
  return { cleared: keys.length };
}
