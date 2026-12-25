import { FundingPrivacy, MemberDot } from "./FundingPrivacy";
import { fundingSections, type FundingGroup } from "./members";
import { useEffect, useRef, useState } from "react";
import { Button, Flex, HStack, Image, Stack, Text } from "@chakra-ui/react";
import { formatUnits, parseUnits, zeroAddress } from "viem";
import type { Account } from "@/chrome/types";
import { getChainConfig } from "@/constants/chainConfig";
import { USDC_LOGO_URL } from "@/constants/externalUrls";
import LoadingDots from "@/components/LoadingDots";
import TokenLogo from "@/components/TokenLogo";
import { RecipientSection } from "@/components/Transfer/RecipientSection";
import { TransferRecipientPicker } from "@/components/Transfer/RecipientPicker";
import { useTransferRecipient } from "@/components/Transfer/hooks/useTransferRecipient";
import { AdaptiveAmountInput, BalanceSlider } from "@/components/shared/AmountControls";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "@/components/ui";

type Quote = {
  quoteId: string; approval: string | null; amount: string; fee: string; balance: string; recipient: string;
  expiresAt: number; needsAuthorization: boolean;
};
const usdc = (amount: bigint | string) => formatUnits(BigInt(amount), 6);

export function Withdrawal({ tankName, group, tankId, accountId, accounts, balance, back, submitted, initialAmount = "" }: {
  tankName?: string; group: FundingGroup; tankId?: string; accountId: string; accounts: Account[]; balance: bigint; back: () => void; initialAmount?: string; submitted: (amount?: string, recipient?: string, fee?: string) => void;
}) {
  const recipient = useTransferRecipient({ accounts, initialRecipient: group.first?.address, fromAddress: "", chainId: 8453, allowInteroperableNames: true });
  const to = recipient.resolvedAddress;
  const resolved = !!to && to !== zeroAddress && recipient.isValid && !recipient.isResolving && !recipient.networkMismatch;
  const ready = resolved && !recipient.isCheckingRecipientKind &&
    (!recipient.isRecipientContract || recipient.acknowledgeContract);
  const [input, setInput] = useState(initialAmount);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; quote?: Quote; error?: string }>();
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const max = input === "max";
  const units = /^\d{1,18}(?:\.\d{0,6})?$/.test(input) ? parseUnits(input, 6) : 0n;
  const valid = max || (units > 0n && units < balance);
  const [allowed, allow] = useState<string>();
  const route = JSON.stringify([tankId, accountId, to?.toLowerCase(), group.version]);
  const needsConsent = resolved && !group.has(to) && route !== allowed;
  const key = ready && valid && !needsConsent ? JSON.stringify([tankId, accountId, to, input, retry]) : "";
  const state = result?.key === key ? result : undefined;
  const quote = state?.quote;
  const estimating = !!key && !state;

  useEffect(() => {
    setResult(undefined);
    if (!key) return;
    let current = true;
    let expiry: ReturnType<typeof setTimeout>;
    const timer = setTimeout(async () => {
      try {
        const response = await chrome.runtime.sendMessage({
          type: "gasTankWithdrawal", action: "quote", tankId, accountId, recipient: to,
          amount: max ? "max" : units.toString(),
        });
        if (!current) return;
        if (response?.error) return setResult({key,error:response.error});
        if (!response?.success || response.recipient.toLowerCase() !== to?.toLowerCase() ||
            (!max && BigInt(response.amount) !== units)) throw new Error();
        setResult({ key, quote: response });
        expiry = setTimeout(() => setResult({ key, error: "Fee quote expired." }),
          Math.max(0, response.expiresAt - Date.now()));
      } catch {
        if (current) setResult({ key, error: "Couldn’t quote this withdrawal. Check the recipient and available USDC." });
      }
    }, max ? 0 : 200);
    return () => { current = false; clearTimeout(timer); clearTimeout(expiry); };
  }, [accountId, key, max, to, units, tankId]);

  async function confirm() {
    if (!quote || busy.current || Date.now() >= quote.expiresAt) return;
    busy.current = true;
    setSending(true);
    try {
      const response = await chrome.runtime.sendMessage({ type: "gasTankWithdrawal", action: "confirm",
        accountId, quoteId: quote.quoteId, amount: quote.amount, fee: quote.fee, approval: quote.approval,
        recipient: quote.recipient, needsAuthorization: quote.needsAuthorization });
      if (response?.success) return submitted(usdc(quote.amount), quote.recipient, usdc(quote.fee));
      setResult({ key, error: response?.error ?? "Withdrawal unavailable. Refresh the quote." });
    } catch {
      // A lost response does not mean the worker failed to submit.
      return submitted();
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  if (recipient.isRecipientPickerOpen) return <TransferRecipientPicker recipientState={recipient}
    groups={fundingSections(recipient.filteredRecipientAccounts, group, <MemberDot/>)} />;
  const amount = max ? BigInt(quote?.amount ?? 0) : units;
  const available = quote ? BigInt(quote.balance) : balance;
  return <AppScreen>
    <AppHeader title="Withdraw" onBack={back} />
    <ScreenBody pt={3}>
      <Stack spacing={3} fontSize="sm" pointerEvents={sending ? "none" : "auto"}>
        <RecipientSection label="Withdraw to" chooserPlacement="field" recipientState={recipient}
          explorerUrl={getChainConfig(8453).explorer ?? ""} />
        {resolved && <FundingPrivacy key={to} group={group} address={to}/>}
        {recipient.networkMismatch && <Text role="alert">Choose a recipient on Base.</Text>}
        <Stack bg="surface.raised" borderWidth="1px" borderColor="border.default" borderRadius="xl" p={3}>
          <HStack>
            <TokenLogo symbol="USDC" logoUrl={USDC_LOGO_URL} size="24px" />
            <Text flex={1} fontWeight="semibold">USDC</Text>
            <Image src="/chainIcons/base.svg" alt="" boxSize="16px" />
            <Text color="fg.secondary">Base</Text>
          </HStack>
          <HStack borderTopWidth="1px" borderColor="border.subtle" pt={1}>
            <AdaptiveAmountInput aria-label="Amount" inputMode="decimal" placeholder="0.0"
              value={max ? quote ? usdc(amount) : "Max" : input} onChange={e => setInput(e.target.value)}
              onFocus={e => { if (max) e.target.select(); }} />
            <Button variant="ghost" size="sm" onClick={() => setInput("max")}>MAX</Button>
          </HStack>
          <BalanceSlider label="Amount percentage" maxReady={available > 0n}
            sliderValue={max ? 100 : available ? Math.min(100, Number(100n * units / available)) : 0}
            onSliderChange={n => setInput(n === 100 ? "max" : usdc(available * BigInt(Math.round(n)) / 100n))} />
          <Text fontSize="xs" color="fg.secondary">Balance · {usdc(available)} USDC</Text>
        </Stack>
        {input && !valid && <Text role="alert">{units >= balance ? "Use Max to leave room for gas." : "Enter a positive amount with up to six decimals."}</Text>}
        {(max || units > 0n) && <Flex justify="space-between" align="center">
          <Text color="fg.secondary">New tank balance</Text>
          {estimating ? <LoadingDots color="fg.muted" /> : <Text>{quote ? usdc(available - amount - BigInt(quote.fee)) + " USDC" : "—"}</Text>}
        </Flex>}
        {state?.error && <Stack><Text role="alert">{state.error}</Text>
          <Button size="sm" onClick={() => setRetry(n => n + 1)}>Refresh quote</Button></Stack>}
      </Stack>
    </ScreenBody>
    <StickyActionBar summary={<Stack spacing={1} fontSize="sm">
      <Flex justify="space-between" gap={3}><Text flexShrink={0} color="fg.secondary">Signing with</Text><Text overflowWrap="anywhere" textAlign="right">{tankName ?? "Gas Tank"}</Text></Flex>
      <Flex justify="space-between" align="center">
        <Text color="fg.secondary">Maximum network fee</Text>
        {estimating ? <LoadingDots color="fg.muted" /> : <Text>{quote ? usdc(quote.fee) + " USDC" : "—"}</Text>}
      </Flex>
    </Stack>} secondaryAction={<Button variant="secondary" isDisabled={sending} onClick={back}>Cancel</Button>}
      primaryAction={needsConsent ? <Button variant="brand" isDisabled={!valid || !ready} onClick={() => allow(route)}>Continue</Button>
        : <Button variant="brand" isLoading={sending} isDisabled={!quote} onClick={confirm}>Withdraw</Button>} />
  </AppScreen>;
}
