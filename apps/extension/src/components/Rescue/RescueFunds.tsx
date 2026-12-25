import { sendPrivateAccountMessage } from "../../lib/privateAccountMessage";
import { RescueFields } from "./RescueFields";
import { GuidedFeeSummary } from "./Route";
import { useRescueRoute } from "./useRescueRoute";
import { expiring, useGuidedQuotes, type QuoteUpdate } from "./useGuidedQuotes";
import { useRescueDestination } from "./useRescueDestination";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, HStack, Text, VStack } from "@chakra-ui/react";
import type { Account } from "@/chrome/types";
import { defaultPayer, local, canPayForRescue } from "@/chrome/rescue/policy";
import { Results } from "./Result";
import { confirmReview, request, type RescueOutcome } from "./rescueRequests";
import { validateAndDeriveAddress } from "@/utils/privateKeyUtils";
import { AppScreen, ScreenBody, StickyActionBar } from "@/components/ui";
import { PayerPicker } from "./PayerPicker";
import { SeedWarning } from "./SeedWarning";
import { GuidedReview } from "./GuidedReview";
import { ImportKey, SourceAccount } from "./SourceAccount";
import { Overview, RecoveryWarning } from "./Overview";
import { InventoryPicker } from "./Inventory";
import { RescueHeader } from "./RescueHeader";
import { scan } from "./inventoryScan";
import { useRescueInventory } from "./useRescueInventory";

function goHome() {
  window.location.replace(chrome.runtime.getURL("index.html"));
}

export default function RescueFunds({ accounts, activeAccountId }: { accounts: Account[]; activeAccountId?: string }) {
  const [launchAccountId] = useState(activeAccountId);
  const [draft, setDraft] = useState(0);
  return <RescueFlow key={draft} accounts={accounts} launchAccountId={launchAccountId} onRestart={() => setDraft((id) => id + 1)} />;
}

function RescueFlow({ accounts, launchAccountId, onRestart }: {
  accounts: Account[];
  launchAccountId?: string;
  onRestart: () => void;
}) {
  const quotes = useGuidedQuotes();
  const { reviews } = quotes;
  const [step, setStep] = useState(0);
  const [sourceId, setSource] = useState("");
  const { inventories, setInventories, replaceInventories, nftIndex, setNftIndex,
    chosen, setChosen, all, revision, refreshing, refreshAssets } = useRescueInventory();
  const pendingChains = step >= 2 ? [...new Set(chosen.map((row) => row.chainId))] : [];
  const { chainId, networks, changeChain, networkError } = useRescueRoute(pendingChains);
  const [manualPayerId, setManualPayer] = useState<string>();
  const [scannedPayerId, setScannedPayer] = useState("");
  const [reviewPayerId, setReviewPayer] = useState("");
  const [remember, setRemember] = useState(true);
  const [rememberOverride, setRememberOverride] = useState(true);
  const [importing, setImporting] = useState(false);
  const [failure, setError] = useState("");
  const error = (step > 0 && step < 4 && !importing && networkError) || failure || quotes.error;
  const [working, setBusy] = useState(false);
  const busy = working || refreshing;
  const [results, setResults] = useState<RescueOutcome[]>([]);
  const secret = useRef<HTMLInputElement>(null);
  const [hasKey, setHasKey] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const source = accounts.find((a) => a.id === sourceId && local(a));
  const payers = useMemo(
    () => accounts.filter((a) => canPayForRescue(source, a)),
    [accounts, source],
  );
  const defaultId = defaultPayer(source);

  const switchNetwork = (id: number) => {
    changeChain(id);
    setChosen([]);
    quotes.reset();
    setError("");
  };
  const destination = useRescueDestination(accounts, source, chainId, busy, {
    networks, pendingChains: step >= 2 ? pendingChains : undefined, changeChain: switchNetwork,
  });
  const recipient = destination.address;
  // Follow the resolved recipient until the user chooses a payer. Keep the
  // payer fixed through network changes unless explicitly overridden.
  const recipientPayer = payers.find((a) => a.address.toLowerCase() === recipient?.toLowerCase());
  const payerId = step >= 2 ? reviewPayerId : manualPayerId ?? recipientPayer?.id ?? defaultId;
  const override = payerId !== scannedPayerId;
  const rememberPayer = (id: string) => id !== defaultId && (id === scannedPayerId ? remember : rememberOverride);
  const payer = payers.find((a) => a.id === payerId);
  const seedWarning = <SeedWarning accounts={accounts} source={source} payer={payer} recipient={recipient} />;

  const body = useRef<HTMLDivElement>(null);
  const positions = useRef<number[]>([]);
  const refresh = step === 3 && (quotes.expired || !!error);
  const contractRecipient = reviews.some((item) => item.contractRecipient);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    if (body.current) body.current.scrollTop = positions.current[step] ?? 0;
  }, [step, importing]);
  useEffect(() => {
    if (step === 3 && quotes.routeChanged && !busy && !networkError && payer && recipient)
      loadFees(payer.id, "rpc");
  });

  function loadFees(id: string, retry: QuoteUpdate = false) {
    if (!recipient) return;
    setError("");
    quotes.load({
      sourceId, payerId: id, recipient, chosen, checkNetwork: destination.checkNetwork,
      remember: rememberPayer(id),
    }, retry);
  }
  const go = (n: number) => {
    positions.current[step] = body.current?.scrollTop ?? 0;
    if (n > step || n === 3) positions.current[n] = 0;
    if (step === 0 && n === 1) {
      const eligible = accounts.filter((a) => a.compromised && local(a));
      const preferred = eligible.find((a) => a.id === launchAccountId);
      chooseSource(preferred?.id ?? eligible[0]?.id ?? "");
    }
    setStep(n);
    setError("");
  };
  const chooseSource = (id: string) => {
    const openingImport = id === "import";
    setImporting(openingImport);
    setHasKey(false);
    setError("");
    if (openingImport) return;
    setSource(id);
    setManualPayer(undefined);
    destination.reset(accounts.find((a) => a.id === id));
    setRemember(true);
    setChosen([]);
    replaceInventories({});
    setResults([]);
    quotes.reset();
  };
  async function next() {
    if (busy || disabled) return;
    setBusy(true);
    setError("");
    try {
      if (step === 0) return go(1);
      if (step === 1 && importing) {
        const parsed = validateAndDeriveAddress(secret.current?.value.trim() || "");
        if (!parsed.valid || !parsed.normalizedKey) throw Error("Check your private key.");
        if (secret.current) secret.current.value = "";
        setHasKey(false);
        const response = await sendPrivateAccountMessage({
          type: "addPrivateKeyAccount",
          privateKey: parsed.normalizedKey,
          displayName: "Exposed wallet",
          compromised: true,
        });
        if (!response?.success || !response.account?.compromised)
          throw Error("Import failed. Unlock with your master password or select an existing account.");
        chooseSource(response.account.id);
        return;
      }
      if (!source || !payer || !recipient)
        throw Error("Choose the source, a fresh recipient and a funded payer.");
      if (step === 1) {
        if (!source.compromised || source.rescueLastRecipient !== recipient) {
          await request({ type: "setCompromised", accountId: source.id, enabled: true, recipient });
        }
        destination.pin(recipient);
        setScannedPayer(payer.id);
        setRememberOverride(true);
        setReviewPayer(payer.id);
        changeChain(chainId);
        replaceInventories(await scan(source.address));
        setResults([]);
        setChosen([]);
        go(2);
      } else if (step === 2) {
        go(3);
        loadFees(payer.id);
      } else if (step === 3) {
        if (refresh || reviews.some(expiring)) return loadFees(payer.id, !failure);
        if (reviews.length !== pendingChains.length || reviews.some((item) =>
          item.insufficientFunds || item.feeTooLow || item.payerId !== payer.id || item.sourceId !== source.id || item.recipient !== recipient
        )) throw Error("Selection changed. Refresh the review.");
        // Only consume the single-use IDs shown together in this review.
        // Each worker operation revalidates its own quote and serializes signing.
        const outcomes = await Promise.allSettled(
          reviews.map((item) => confirmReview(item, contractRecipient, rememberPayer(payer.id))),
        );
        const completed = outcomes.map((outcome, index): RescueOutcome => {
          const chainId = reviews[index].chainId!;
          if (outcome.status === "fulfilled") return { chainId, ...outcome.value };
          return { chainId, error: outcome.reason instanceof Error ? outcome.reason.message : "Check submission status." };
        });
        if (completed.length === 1 && "error" in completed[0]) throw Error(completed[0].error);
        quotes.reset();
        setResults(completed);
        setChosen([]);
        go(4);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check your selection and try again.");
    } finally {
      setBusy(false);
    }
  }
  const disabled =
    (step > 0 && !importing && (!source || !payer || !recipient || !!networkError)) ||
    (step === 1 && importing && !hasKey) ||
    (step === 2 && !chosen.length) ||
    (step === 3 && (quotes.loading || !quotes.rows.length));
  const back = () => {
    if (step === 0) return goHome();
    if (importing) {
      setImporting(false);
      setError("");
      return;
    }
    if (step === 1) return onRestart();
    if (step === 3) quotes.reset();
    if (step === 2 && override) setRemember(rememberOverride);
    go(step === 4 ? 1 : step - 1);
  };
  const action = step === 4 ? (
    <Button variant="brand" fontSize="sm" onClick={goHome}>
      Go Home
    </Button>
  ) : (
    <Button
      px={2}
      fontSize="sm"
      sx={{ "@media (max-width: 350px)": { fontSize: "xs" } }}
      variant="brand"
      isLoading={working}
      isDisabled={disabled || refreshing}
      onClick={(event) => {
        // A double-click on Review rescue must not also sign the new review.
        if (step === 3 && event.detail > 1) return;
        void next();
      }}
    >
      {["Get started", importing ? "Import key" : "Scan assets", "Review rescue", refresh ? "Refresh" : "Sign and rescue"][step]}
    </Button>
  );
  const contentWidth = step === 0 ? "440px" : "560px";
  return (
    <AppScreen>
      <ScreenBody ref={body} pb={step === 0 ? 0 : undefined}>
        <VStack
          maxW={contentWidth}
          minH={step === 0 ? "100%" : undefined}
          mx="auto"
          align="stretch"
          spacing={5}
          pt={{ base: 4, md: 8 }}
          fontSize="md"
          overflowWrap="anywhere"
        >
          <RescueHeader
            step={step}
            importing={importing}
            busy={busy}
            refreshing={refreshing}
            onRefresh={() => source && !busy && refreshAssets(source.address, setError)}
            title={title}
            back={back}
            onHome={goHome}
            networks={networks}
          />
          {step === 0 ? (
            <Overview />
          ) : (
            <RescueFields busy={busy}>
              {step === 1 && (
                <VStack align="stretch" spacing={4}>
                  {importing ? (
                    <ImportKey secret={secret} setHasKey={setHasKey} />
                  ) : (
                    <SourceAccount source={source} accounts={accounts} busy={busy} chooseSource={chooseSource} />
                  )}
                  {!importing && source && (
                    <>
                      {destination.field}
                      {destination.notice}
                      <PayerPicker
                        chainId={chainId}
                        payers={payers}
                        payer={payer}
                        defaultId={defaultId}
                        onSelect={setManualPayer}
                        remember={remember}
                        onRemember={setRemember}
                        disabled={busy}
                      />
                      {seedWarning}
                    </>
                  )}
                </VStack>
              )}
              {(step === 2 || step === 3) && (
                <VStack align="stretch" spacing={3} display={step === 2 ? "flex" : "none"}>
                  {step === 2 && destination.notice}
                  <InventoryPicker
                    all={all}
                    revision={revision}
                    nftIndex={nftIndex}
                    setNftIndex={setNftIndex}
                    inventories={inventories}
                    setInventories={setInventories}
                    networks={networks}
                    chosen={chosen}
                    setChosen={(rows) => {
                      setError("");
                      setChosen(rows);
                    }}
                  />
                </VStack>
              )}
              {step === 3 && source && recipient && (
                <VStack align="stretch" spacing={4}>
                  <GuidedReview
                    rows={quotes.rows} chosen={chosen} source={source.address} recipient={recipient} busy={busy}
                    onRemove={(id) => {
                      if (busy) return;
                      const remaining = chosen.filter((asset) => asset.chainId !== id);
                      setChosen(remaining);
                      if (!remaining.length) return back();
                      quotes.removeNetwork(id);
                      title.current?.focus({ preventScroll: true });
                    }}
                  />
                  {seedWarning}
                  {destination.notice}
                </VStack>
              )}
              {step === 4 && <Results results={results} sourceId={sourceId} />}
            </RescueFields>
          )}
        </VStack>
      </ScreenBody>
      <StickyActionBar
        maxW={`calc(${contentWidth} + 2rem)`}
        mx="auto"
        borderTopRadius={{ base: 0, md: "lg" }}
        overflowWrap="anywhere"
        primaryAction={action}
        secondaryAction={
          step > 0 && (
            <Button variant="ghost" fontSize="sm" isDisabled={busy} onClick={back}>
              Back
            </Button>
          )
        }
        notice={
          step === 0 ? (
            <RecoveryWarning />
          ) : error || quotes.expired ? (
            <Text color="status.error.emphasis" fontSize="sm" maxH="20vh" overflowY="auto" whiteSpace="pre-line" role="alert">
              {error || "Review expired. Refresh to update fees."}
            </Text>
          ) : step === 3 && contractRecipient && (
            <Text color="status.warning.emphasis" fontSize="sm" role="alert">
              <Text as="span" fontWeight="600">Smart contract recipient</Text>
              {" · "}Only sign if the contract accepts these assets. Otherwise they may be lost.
            </Text>
          )
        }
        summaryGap={step === 3 ? 3 : 1}
        summary={
          step === 3 ? (
            <GuidedFeeSummary
              onGasChange={(review, fees) => payer && loadFees(payer.id, { review, fees })}
              rows={quotes.rows} inventories={inventories} payers={payers} payer={payer} networks={networks}
              defaultId={defaultId ?? scannedPayerId}
              remember={override ? rememberOverride : remember}
              onRemember={override ? setRememberOverride : setRemember}
              disabled={busy || !recipient}
              onSelect={(id) => {
                if (id === payerId) return;
                setReviewPayer(id);
                setManualPayer(id);
                loadFees(id);
              }}
            />
          ) : step === 2 && (
            <HStack justify="space-between" fontSize="sm" color="fg.secondary">
              <Text aria-live="polite">
                {chosen.length} selected
                {pendingChains.length > 1 && " · " + pendingChains.length + " networks"}
              </Text>
              <Button
                size="sm"
                variant="ghost"
                isDisabled={busy || !chosen.length}
                onClick={() => { setChosen([]); setError(""); }}
              >
                Clear selection
              </Button>
            </HStack>
          )
        }
      />
    </AppScreen>
  );
}
