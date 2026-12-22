import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Box, Button, Checkbox, HStack, Skeleton, Text, VStack } from "@chakra-ui/react";
import type { Account } from "@/chrome/types";
import { defaultPayer, canPayForRescue } from "@/chrome/rescue/policy";
import type { SponsoredTarget } from "@/chrome/rescue/sponsoredTypes";
import { supportsRescueChain } from "@/chrome/rescue/capabilities";
import { ConfirmationScreen, type ConfirmationScreenProps } from "@/components/ui";
import { useThemedToast } from "@/hooks/useThemedToast";
import { FromAccountDisplay } from "../FromAccountDisplay";
import { SimulationFailureConfirmButton } from "../RequestConfirmation/SimulationFailureConfirmButton";
import { ForwardClaim, type ClaimDraft } from "./ForwardClaim";
import { SeedWarning } from "./SeedWarning";
import { GuidedFeeSummary, RouteWarning } from "./Route";
import { expiring, useGuidedQuotes, type QuoteUpdate } from "./useGuidedQuotes";
import { confirmReview, submissionMessage } from "./rescueRequests";

type Props = {
  source: Account;
  chainId: number;
  target: SponsoredTarget;
  disabled?: boolean;
  allowForward?: boolean;
  functionName?: string;
  simulationReverted?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onSubmitted: (result: Awaited<ReturnType<typeof confirmReview>>) => void;
};

function SponsoredSummary({ chainId, address }: { chainId: number; address: string }) {
  return (
    <VStack align="stretch" spacing={1}>
      <HStack justify="space-between" minW={0} px={2}>
        <Text color="status.warning.emphasis" fontSize="xs" fontWeight="600" flexShrink={0}>
          Compromised signer
        </Text>
        <Box minW={0}>
          <FromAccountDisplay chainId={chainId} address={address} />
        </Box>
      </HStack>
      {!supportsRescueChain(chainId) && (
        <Text fontSize="sm" role="alert" color="status.warning.emphasis">
          Gas sponsorship is unavailable on this network.
        </Text>
      )}
    </VStack>
  );
}

/** Scope the payer, fee and claim draft to this exact request. */
export function SponsoredConfirmationScreen({
  sponsorship,
  ...screen
}: ConfirmationScreenProps & { sponsorship?: Props | null }) {
  if (!sponsorship) return <ConfirmationScreen {...screen} />;
  const { target, source, chainId } = sponsorship;
  // Unsupported networks still need the original request and its Reject action.
  if (!supportsRescueChain(chainId)) {
    return (
      <ConfirmationScreen
        {...screen}
        actionSummary={<SponsoredSummary address={source.address} chainId={chainId} />}
        confirmAction={<Button variant="brand" size="sm" isDisabled>Unsupported</Button>}
      />
    );
  }
  return (
    <SponsoredCalls
      key={JSON.stringify([target, source.id, chainId])}
      {...sponsorship}
      screen={screen}
    />
  );
}

function SponsoredCalls({
  screen,
  source,
  chainId,
  target,
  disabled,
  simulationReverted,
  onSubmitted,
  onBusyChange,
  allowForward,
  functionName,
}: Props & { screen: ConfirmationScreenProps }) {
  const [accounts, setAccounts] = useState<Account[]>();
  const defaultId = defaultPayer(source);
  const [payerId, setPayer] = useState(defaultId ?? "");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [contractConsent, setContractConsent] = useState("");
  const toast = useThemedToast();
  useEffect(() => {
    let active = true;
    chrome.runtime.sendMessage({ type: "getAccounts" })
      .then((rows: Account[]) => {
        if (active) setAccounts(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (active) setAccounts([]);
      });
    return () => { active = false; };
  }, []);

  const payers = useMemo(
    () => accounts?.filter((a) => canPayForRescue(source, a)) ?? [],
    [accounts, source],
  );
  const payer = payers.find((a) => a.id === payerId);
  const output = target.kind === "swap" ? target.entries.find((e) => e.rescueOutput)?.rescueOutput : undefined;
  const allowClaim = allowForward;
  const recipientInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<ClaimDraft>("pending");
  const forward = allowClaim && typeof draft === "object" ? draft : undefined;
  const quotes = useGuidedQuotes();
  const { relay, rpcUrl } = quotes.routeFor(chainId);
  const canQuote = !!payer && (!allowClaim || draft === "off" || !!forward);
  const savePayer = remember && payerId !== defaultId;
  const load = (update?: QuoteUpdate) => {
    setFailure("");
    if (!canQuote) return;
    quotes.load({ target, chainId, sourceId: source.id, payerId, remember: savePayer, forward, functionName }, update);
  };

  // Invalidate the visible quote before paint. A typing pause coalesces claim
  // amount changes. The request itself is keyed by its full fingerprint above.
  // The request component is keyed by target, so only pricing inputs should
  // retrigger the effect. Keep the latest callbacks for the delayed quote.
  const actions = useRef({ load, reset: quotes.reset });
  useLayoutEffect(() => { actions.current = { load, reset: quotes.reset }; });
  const claimKey = JSON.stringify(forward);
  const lastClaim = useRef(claimKey);
  useLayoutEffect(() => {
    const changed = claimKey !== lastClaim.current;
    lastClaim.current = claimKey;
    setFailure("");
    if (!canQuote) return actions.current.reset();
    if (!claimKey || !changed) return actions.current.load();
    actions.current.reset();
    const timer = window.setTimeout(() => actions.current.load(), 300);
    return () => window.clearTimeout(timer);
  }, [canQuote, payerId, claimKey, relay, rpcUrl]);

  const row = quotes.rows[0];
  const review = row?.review;
  const error = failure || row?.error || (quotes.expired && "Fees expired. Refresh to update.");
  const approved = !!review && (!review.contractRecipient || contractConsent === review.id);
  const blocked = busy || disabled || !canQuote || quotes.loading || (!error && !approved);
  async function confirm() {
    if (blocked || !payer) return;
    if (error || !review || expiring(review)) return load();
    if (review.payerId !== payer.id || review.sourceId !== source.id || review.relay !== relay ||
        review.chainId !== chainId || review.insufficientFunds || review.feeTooLow) return;
    setBusy(true);
    onBusyChange?.(true);
    try {
      const result = await confirmReview(review, approved, savePayer);
      if (target.kind !== "swap") {
        toast({
          status: result.accepted ? "info" : "warning",
          title: result.accepted ? submissionMessage(result.record) : "Submission uncertain. Check Activity.",
        });
      }
      onSubmitted(result);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Refresh the request and try again.");
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  const label = error ? "Refresh" : relay === "public" ? "Sign and send" : "Sign privately";
  return (
    <ConfirmationScreen
      {...screen}
      {...(busy ? { inert: "" } : {})}
      isBackDisabled={busy || screen.isBackDisabled}
      sectionSpacing={allowClaim ? 3 : screen.sectionSpacing}
      financialImpactTitle={allowClaim && !screen.financialImpact ? null : screen.financialImpactTitle}
      financialImpact={allowClaim ? (
        <ForwardClaim inputRef={recipientInput} chainId={chainId} source={source} accounts={accounts} busy={busy} onChange={setDraft}>
          {screen.financialImpact}
        </ForwardClaim>
      ) : screen.financialImpact}
      actionSummary={
        <VStack align="stretch" spacing={1}>
          {screen.actionSummary}
          <SponsoredSummary address={source.address} chainId={chainId} />
          {!accounts ? <Skeleton h="36px" rounded="lg" /> : (
            <GuidedFeeSummary
              showBalances
              rows={row ? [row] : [{ chainId, relay, idle: !canQuote }]}
              networks={[chainId]}
              payers={payers}
              payer={payer}
              defaultId={defaultId}
              disabled={busy}
              remember={remember}
              onRemember={setRemember}
              onSelect={setPayer}
              onGasChange={(item, fees) => load({ review: item, fees })}
            />
          )}
          {accounts && !payers.length && (
            <Text role="alert" color="status.error.emphasis" fontSize="sm">
              No eligible gas payer. Add another account.
            </Text>
          )}
          <SeedWarning compact accounts={accounts ?? []} source={source} payer={payer}
            recipient={review?.assets.length ? review.recipient : output?.recipient ?? forward?.recipient} />
          <RouteWarning relay={relay} compact />
          {error ? (
            <Text role="alert" color="status.error.emphasis" fontSize="xs" maxH="12vh" overflowY="auto">
              {error}
            </Text>
          ) : review?.contractRecipient && (
            <Checkbox variant="commitment" minH="36px" isChecked={approved} isDisabled={busy || quotes.loading}
              onChange={(event) => setContractConsent(event.target.checked ? review.id : "")}>
              <Text fontSize="xs">I verified the recipient contract accepts these assets.</Text>
            </Checkbox>
          )}
        </VStack>
      }
      confirmAction={allowClaim && draft === "recipient" ? (
        <Button variant="brand" fontSize="sm" px={2} isDisabled={busy || disabled} onClick={() => {
          recipientInput.current?.scrollIntoView({ block: "center" });
          recipientInput.current?.focus({ preventScroll: true });
        }}>
          Set recipient
        </Button>
      ) : simulationReverted && !error ? (
        <SimulationFailureConfirmButton
          key={review?.id} requestKind={target.kind === "batchTransaction" ? "batch" : "transaction"}
          disabledReason={null} isDisabled={!!blocked} isLoading={busy} simulationFailed label={label} onConfirm={confirm}
        />
      ) : (
        <Button variant="brand" fontSize="sm" px={2} isDisabled={!!blocked} isLoading={busy}
          onClick={(event) => { if (event.detail < 2) void confirm(); }}>
          {label}
        </Button>
      )}
    />
  );
}
