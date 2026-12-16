import { useEffect, useMemo, useRef, useState } from "react";
import { parseInteroperableName, InteroperableNameError, type InteroperableName } from "@/lib/interoperableNames";
import { resolveInteroperableAddress, resolveInteroperableChain } from "@/lib/erc7828Resolution";
import { isXnsName, resolveXnsAddress } from "@/lib/xnsResolution";

interface Resolution {
  key: string; chainId: number | null; address: string | null; error: string | null; isResolving: boolean;
}

/** Send-only opt-in. Results remain bound to the complete qualified input. */
export function useInteroperableRecipient(input: string, enabled: boolean, selectedChainId: number) {
  const active = enabled && input.includes("@");
  const key = active ? input : "";
  const isXns = isXnsName(key);
  const lookupKey = isXns ? `${selectedChainId}:${key}` : key;
  const epoch = useRef({ input: lookupKey, value: 0 });
  if (epoch.current.input !== lookupKey) epoch.current = { input: lookupKey, value: epoch.current.value + 1 };
  const requestKey = `${epoch.current.value}:${key}`;
  const parsed = useMemo((): { value: InteroperableName | null; error: string | null } => {
    if (!key || isXns) return { value: null, error: null };
    try { return { value: parseInteroperableName(key), error: null }; }
    catch (error) { return { value: null, error: error instanceof Error ? error.message : "Invalid chain-specific recipient." }; }
  }, [key, isXns]);
  const [resolution, setResolution] = useState<Resolution>({ key: "", chainId: null, address: null, error: null, isResolving: false });
  useEffect(() => {
    const qualified = parsed.value;
    if (!qualified && !isXns) return;
    let cancelled = false;
    let chainId: number | null = null;
    setResolution({ key: requestKey, chainId, address: null, error: null, isResolving: true });
    const timer = setTimeout(() => {
      void (async () => {
        try {
          if (!qualified) {
            const address = await resolveXnsAddress(key);
            if (!cancelled) setResolution({
              key: requestKey, chainId: null, address, isResolving: false,
              error: address ? null : "This XNS name has no receiving address.",
            });
            return;
          }
          chainId = await resolveInteroperableChain(qualified);
          if (cancelled) return;
          setResolution({ key: requestKey, chainId, address: null, error: null, isResolving: true });
          const address = await resolveInteroperableAddress(qualified, chainId);
          if (!cancelled) setResolution({ key: requestKey, chainId, address, error: null, isResolving: false });
        } catch (error) {
          if (cancelled) return;
          // Only expose our fixed validation errors, never a provider's URL or response text.
          const safeError = error instanceof InteroperableNameError
            ? error.message : isXns ? "Could not resolve this XNS name. Check your Ethereum RPC."
            : "Could not resolve this recipient. Check the chain label and your Ethereum RPC.";
          setResolution({ key: requestKey, chainId, address: null, error: safeError, isResolving: false });
        }
      })();
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [requestKey, parsed, key, isXns]);
  const current = resolution.key === requestKey;
  return {
    active, isXns, parsed: parsed.value,
    chainId: active && current ? resolution.chainId : null,
    address: active && current && !parsed.error ? resolution.address : null,
    error: parsed.error ?? (active && current ? resolution.error : null),
    isResolving: active && (isXns || !!parsed.value) && (!current || resolution.isResolving),
  };
}
