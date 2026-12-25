import { feeTierIndex, feeTiers } from "@walletchan/shared/feeTiers";
import { STAKING_ADDRESSES } from "@/components/Staking/constants";
import { previewAssets } from "./previewAssets";

/** Deterministic public token metadata for preview screens; never a live lookup. */
export function previewTokenMetadata(tokenAddress: unknown, customAddress: string) {
  const normalized = String(tokenAddress || "").toLowerCase();
  if (normalized === customAddress.toLowerCase() || normalized === STAKING_ADDRESSES.wchan.toLowerCase()) {
    return { success: true, data: { name: "WalletChan", symbol: "WCHAN", decimals: 18, logoUrl: previewAssets.brand.walletChan } };
  }
  const native = normalized === "native";
  return { success: true, data: {
    name: native ? "Ether" : "USD Coin", symbol: native ? "ETH" : "USDC",
    decimals: native ? 18 : 6,
    logoUrl: native ? previewAssets.chains.ethereum : previewAssets.tokens.usdc,
  } };
}

export function previewTokenPrice(address: unknown) {
  const token = String(address ?? "").toLowerCase();
  if (token === STAKING_ADDRESSES.wchan.toLowerCase()) return 0.000001;
  return token === "native" ? 1749.69 : 1;
}

export const previewVaultApy = { totalApy: 6, wchanApy: 4, wethApy: 2 };

const shares = 350_000_000n * 10n ** 18n;
const { bps } = feeTiers[feeTierIndex(shares)];
export const previewFee = { feeBps: String(bps), isPremiumFee: bps < feeTiers[0].bps };

export function previewSwapFee(token: string, buyAmount: string) {
  const amount = String(BigInt(buyAmount) * BigInt(bps) / 10000n);
  return { ...previewFee, fees: { integratorFee: { token, amount, type: "volume" } } };
}

export function previewStakingState(balanceOnly: boolean) {
  const stakedBalance = shares.toString();
  return balanceOnly ? { stakedBalance } : {
    stakedBalance,
    wchanBalance: (500_000_000n * 10n ** 18n).toString(),
    allowance: "0",
    penaltyBps: "0",
    lastDepositTimestamp: "0",
    earnedWeth: "0",
    previewAmount: null,
  };
}

export function previewPrice(route: string, scenario: string, message: { type: string; chainId?: number; address: string }) {
  const native = message.type === "fetchNativePrice";
  const tank = (route === "tx" && scenario.startsWith("gas-tank")) || scenario.startsWith("tank-");
  if (tank && (native || message.address === "native")) return 3600;
  return native ? (message.chainId === 8453 ? 1749.69 : 3600) : previewTokenPrice(message.address);
}
