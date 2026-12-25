import { useCallback, useEffect, useRef, useState } from "react";

// The account authorizes a read. Switching signers does not change the tank.
export function useTankBalance(accountId: string, tankId: string | null | undefined) {
  const reader = useRef(accountId);
  const [revision, setRevision] = useState(0);
  const [balance, setBalance] = useState<bigint | null>();
  const [balanceError, setBalanceError] = useState<string>();
  const refreshBalance = useCallback(() => setRevision(n => n + 1), []);

  useEffect(() => { reader.current = accountId; }, [accountId]);
  useEffect(() => {
    let current = true;
    if (!tankId) return;
    void chrome.runtime.sendMessage({ type: "getGasTankBalance", accountId: reader.current, tankId }).then(result => {
      if (!current) return;
      setBalanceError(result?.error);
      const value = result?.balance;
      setBalance(result?.success && typeof value === "string" && /^\d{1,78}$/.test(value)
        ? BigInt(value) : null);
    }).catch(() => { if (current) setBalance(null); });
    return () => {
      current = false;
    };
  }, [revision, tankId]);

  return { balance: tankId === null ? 0n : balance, balanceError, refreshBalance };
}
