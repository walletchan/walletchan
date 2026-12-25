import { useEffect, useState } from "react";
import type { Flight } from "@/chrome/walletConnectSigner/flights";
import { isWalletRejection } from "@/chrome/walletConnectSigner/rejection";

// Only the renderer that sent the request owns its waiting/rejection screen.
// The worker still consumes the prompt before dispatch to prevent replay.
const held = new Set<string>();
export function holdsWalletReview(kind: Flight["kind"], id?: string) {
  return !!id && held.has(kind + ":" + id);
}

export function useWalletConnectReview(kind: Flight["kind"], id: string, remote: boolean) {
  const key = kind + ":" + id;
  const [rejected, setRejected] = useState<string>();
  useEffect(() => () => { held.delete(key); }, [key]);
  return {
    rejected: rejected === key,
    begin() {
      if (!remote) return;
      setRejected(undefined);
      held.add(key);
    },
    settle(error?: string) {
      if (!remote) return false;
      held.delete(key);
      if (!isWalletRejection(error)) return false;
      setRejected(key);
      return true;
    },
  };
}
