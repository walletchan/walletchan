import { DRIP_ADDRESSES } from "@walletchan/contract-addresses";

export const STAKING_CHAIN_ID = 8453;
export const STAKING_CHAIN_NAME = "Base";
export const PENALTY_DURATION_SECONDS = 7 * 24 * 60 * 60;
export const STAKING_ADDRESSES = DRIP_ADDRESSES[STAKING_CHAIN_ID];

// Shared by the wallet menu and both staking entry points.
export const WCHAN_SWAP = {
  sell: {
    symbol: "ETH", name: "Ether", contractAddress: "native", chainId: STAKING_CHAIN_ID,
    decimals: 18, balance: "0", balanceFormatted: "0", priceUsd: 0, valueUsd: 0,
  },
  buy: {
    address: STAKING_ADDRESSES.wchan, name: "WalletChan", symbol: "WCHAN",
    decimals: 18, logoURI: "/walletchan-icon.png",
  },
} as const;
