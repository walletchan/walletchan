import type { Address, PublicClient } from "viem";

// One worker-only entry per reader. Estimates and signing always read independently.
export function reviewBalance(lifetime = 5_000) {
  let recent: { key: string; at: number; read: Promise<bigint> } | undefined;
  function peek(key: string) {
    if (!recent || recent.key !== key) return;
    const age = Date.now() - recent.at;
    return age >= 0 && age < lifetime ? recent.read : undefined;
  }
  return {
    peek,
    clear() { recent = undefined; },
    record(key: string, read: Promise<bigint>) {
      const entry = { key, at: Date.now(), read };
      recent = entry;
      const clear = () => { if (recent === entry) recent = undefined; };
      setTimeout(clear, lifetime);
      void read.catch(clear);
      return read;
    },
    take(key: string) {
      const read = peek(key);
      if (read) recent = undefined;
      return read;
    },
  };
}

const native = reviewBalance();

export function estimateBalance(client: PublicClient, chainId: number, address: Address) {
  const read = client.getBalance({ address });
  const url = client.transport.url;
  return url ? native.record(JSON.stringify([chainId, url, address.toLowerCase()]), read) : read;
}

export function refillBalance(client: PublicClient, chainId: number, address: Address) {
  return native.take(JSON.stringify([chainId, client.transport.url, address.toLowerCase()]))
    ?? client.getBalance({ address });
}
