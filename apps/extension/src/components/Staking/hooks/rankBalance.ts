const ttl = 30_000;
let cached: { owner: string; balance: bigint; expires: number } | undefined;
let pending: { owner: string; promise: Promise<bigint | null> } | undefined;

export function cachedShares(owner: string) {
  return cached?.owner === owner && cached.expires > Date.now() ? cached.balance : null;
}

export function rememberShares(owner: string, balance: bigint) {
  pending = undefined;
  cached = { owner, balance, expires: Date.now() + ttl };
}

export function clearShares() {
  pending = cached = undefined;
}

export function readShares(owner: string): Promise<bigint | null> {
  const balance = cachedShares(owner);
  if (balance !== null) return Promise.resolve(balance);
  if (pending?.owner === owner) return pending.promise;
  const promise = new Promise<string | undefined>(resolve => {
    chrome.runtime.sendMessage({ type: "getWchanStakingState", owner, balanceOnly: true }, response => {
      resolve(!chrome.runtime.lastError && response?.success ? response.data?.stakedBalance : undefined);
    });
  }).then(raw => {
    if (pending?.promise !== promise) return cachedShares(owner);
    pending = undefined;
    if (typeof raw !== "string" || !/^\d{1,78}$/u.test(raw)) return null;
    const shares = BigInt(raw);
    rememberShares(owner, shares);
    return shares;
  });
  pending = { owner, promise };
  return promise;
}

export function nextRankRefresh(owner: string) {
  return cached?.owner === owner ? Math.max(0, cached.expires - Date.now()) : ttl;
}
