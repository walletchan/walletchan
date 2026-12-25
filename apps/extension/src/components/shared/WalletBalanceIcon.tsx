import { Icon } from "@chakra-ui/react";

// Lucide `wallet-minimal`, ISC licensed: https://lucide.dev/icons/wallet-minimal
export function WalletBalanceIcon({ size = "12px" }: { size?: string }) {
  return (
    <Icon
      viewBox="0 0 24 24"
      boxSize={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17 14h.01" />
      <path d="M7 7h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14" />
    </Icon>
  );
}
