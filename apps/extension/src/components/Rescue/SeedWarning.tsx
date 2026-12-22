import { WarningTwoIcon } from "@chakra-ui/icons";
import { HStack, Text } from "@chakra-ui/react";
import type { Account } from "@/chrome/types";

export function SeedWarning({
  accounts,
  source,
  payer,
  recipient,
  compact,
}: {
  compact?: boolean;
  accounts: Account[];
  source?: Account;
  payer?: Account;
  recipient?: string | null;
}) {
  if (source?.type !== "seedPhrase" || !source.seedGroupId) return null;
  const sharesSeed = (account: Account) =>
    account.type === "seedPhrase" &&
    account.seedGroupId === source.seedGroupId &&
    account.address.toLowerCase() !== source.address.toLowerCase();
  const gas = payer && sharesSeed(payer);
  const receives =
    recipient && accounts.some((a) => a.address.toLowerCase() === recipient.toLowerCase() && sharesSeed(a));
  if (!gas && !receives) return null;

  return (
    <HStack role="status" color="status.warning.emphasis" spacing={2} align="center">
      <WarningTwoIcon aria-hidden />
      <Text fontSize={compact ? "xs" : "sm"}>
        {gas && receives
          ? "The recipient and gas payer share"
          : gas
            ? "The gas payer shares"
            : "The recipient shares"}{" "}
        the compromised account’s seed phrase.
        {!compact && " If the phrase leaked, every account it controls is at risk."}
      </Text>
    </HStack>
  );
}
