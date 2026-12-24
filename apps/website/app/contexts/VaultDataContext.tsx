"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  ReactNode,
} from "react";

const POLLING_INTERVAL = 30_000;

export interface VaultSnapshot {
  timestamp: number;
  wethPerShare: string;
  wethPriced: boolean;
  tvlPriced: boolean;
}

export interface VaultData {
  snapshot?: VaultSnapshot;
  totalApy: number;
  wchanApy: number;
  wethApy: number;
  totalStaked: string;
  tvlUsd: number;
  sharePrice: string;
}

interface VaultDataContextType {
  vaultData: VaultData | null;
  isLoading: boolean;
  refetchVaultData: () => void;
}

const VaultDataContext = createContext<VaultDataContextType>({
  vaultData: null,
  isLoading: true,
  refetchVaultData: () => {},
});

export function VaultDataProvider({ children }: { children: ReactNode }) {
  const [vaultData, setVaultData] = useState<VaultData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchVaultData = useCallback(async () => {
    try {
      const res = await fetch("/api/vault-data");
      if (!res.ok) throw new Error(`vault-data API ${res.status}`);
      const data = await res.json();

      setVaultData({
        snapshot: data.snapshot,
        totalApy: data.totalApy ?? 0,
        wchanApy: data.wchanApy ?? 0,
        wethApy: data.wethApy ?? 0,
        totalStaked: data.totalStaked ?? "0",
        tvlUsd: data.tvlUsd ?? 0,
        sharePrice: data.sharePrice ?? "0",
      });
    } catch (error) {
      // Keep the last public values but stop presenting them as a fresh snapshot.
      setVaultData(previous => previous?.snapshot ? { ...previous, snapshot: undefined } : previous);
      console.error("Failed to fetch vault data:", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVaultData();
    const interval = setInterval(() => fetchVaultData(), POLLING_INTERVAL);

    return () => clearInterval(interval);
  }, [fetchVaultData]);

  return (
    // @ts-ignore React 19 types conflict with monorepo React 18 types on Vercel
    <VaultDataContext.Provider
      value={{ vaultData, isLoading, refetchVaultData: fetchVaultData }}
    >
      {children}
    </VaultDataContext.Provider>
  );
}

export function useVaultData() {
  return useContext(VaultDataContext);
}
