import type { ReactNode } from "react";
import { ExternalLinkIcon } from "@chakra-ui/icons";
import { Box, Flex, Link, Stack, Text } from "@chakra-ui/react";
import { formatUnits, parseUnits } from "viem";
import { ActivityStatusLabel } from "@/components/Activity/ActivityStatus";
import ChainIcon from "../ChainIcon";
import { GasTankLabel, TokenAmount } from "./ReceiptValues";
import TokenLogo from "@/components/TokenLogo";
import { getChainConfig } from "@/constants/chainConfig";
import { USDC_LOGO_URL } from "@/constants/externalUrls";
import { formatUsd } from "@/lib/currencyFormatUtils";

const card = {
  bg: "surface.raised", borderWidth: "1px", borderColor: "border.default",
  borderRadius: "xl", p: 3, spacing: 1,
};

function Line({ label, children }: { label: string; children: ReactNode }) {
  return <Flex align="center" justify="space-between" gap={2} minH="30px" fontWeight="medium">
    <Text color="fg.secondary" flexShrink={0}>{label}</Text>
    <Box minW={0} textAlign="right" overflowWrap="anywhere">{children}</Box>
  </Flex>;
}

type ReceiptProps = {
  tankName?: string;
  amount: string;
  fee?: string;
  status: "success" | "pending" | "failed";
  txHash?: string;
  recipient: ReactNode;
  logoUrl?: string;
};

// Amount is decimal USDC. The receipt fee is already in six-decimal base units.
export function WithdrawalReceipt({ tankName, amount, fee, status, txHash, recipient, logoUrl }: ReceiptProps) {
  const confirmed = status === "success";
  const pending = status === "pending";
  const explorer = getChainConfig(8453).explorer;
  const charge = fee === undefined ? undefined : BigInt(fee);
  const requested = parseUnits(amount, 6);
  const debited = (confirmed ? requested : 0n) + (charge ?? 0n);
  const headline = formatUsd(Number(confirmed ? debited : requested) / 1e6);
  const feeText = charge === undefined ? "" : formatUnits(charge, 6);
  const feeDollars = Number(feeText).toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 6 });

  const usdc = (value: string) => (
    <TokenAmount value={value + " USDC"} logo={logoUrl ?? USDC_LOGO_URL} />
  );

  return <Stack spacing={3} fontSize="sm">
    <Stack align="center" spacing={2} py={4}>
      <TokenLogo symbol="USDC" size="36px" logoUrl={logoUrl ?? USDC_LOGO_URL} />
      <Text color="fg.secondary">Withdrawal</Text>
      <Text fontSize={headline.length > 13 ? "2xl" : "32px"} lineHeight="1.15" fontWeight="bold"
        letterSpacing="-1px" color={confirmed ? "status.error.emphasis" : "fg.secondary"} overflowWrap="anywhere">
        {(confirmed ? "−" : "") + headline}
      </Text>
      <ActivityStatusLabel label={confirmed ? "Confirmed" : pending ? "Pending" : "Failed"}
        tone={confirmed ? "success" : pending ? "info" : "error"} isPending={pending} />
    </Stack>
    <Stack {...card}>
      <Line label="From"><GasTankLabel name={tankName} /></Line>
      <Line label="To">{recipient}</Line>
      {explorer && txHash && /^0x[0-9a-f]{64}$/i.test(txHash) &&
        <Line label="Transaction">
          <Link href={explorer + "/tx/" + txHash} isExternal aria-label="View withdrawal on Base explorer"
            display="inline-flex" alignItems="center" gap={1} verticalAlign="middle">
            <ChainIcon chainId={8453} chainName="Base" size="15px" />
            Base <ExternalLinkIcon />
          </Link>
        </Line>}
      <Line label={confirmed ? "Received" : "Requested"}>{usdc(amount)}</Line>
    </Stack>
    {status === "failed" && <Text px={1} color="fg.secondary">
      {txHash ? "The withdrawal reverted. The recipient didn’t receive USDC." : "The withdrawal wasn’t sent. Your USDC is still in your Gas Tank."}
    </Text>}
    {!pending && charge !== undefined && <Stack {...card}>
      <Line label="Network fee">{"$" + feeDollars}</Line>
      <Box pt={1} borderTopWidth="1px" borderColor="border.subtle">
        <Line label="Total debited">{usdc(formatUnits(debited, 6))}</Line>
      </Box>
    </Stack>}
  </Stack>;
}
