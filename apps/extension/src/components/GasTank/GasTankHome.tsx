import { TankSeeds, useTankSeeds } from "./TankSeeds";
import type { Account } from "@/chrome/types";
import { refillSize, saveRefillSize } from "@/chrome/gasTank/refillPreference";
import { RefillAmount, RefillSetting } from "./RefillAmount";
import { Withdrawal } from "./Withdrawal";
import { isPending, useTankEntries, type TankRow } from "./useTankEntries";
import { GasTankGuide, TankOverview, TransactionDetails } from "./TankOverview";
import { TopUp } from "./TopUp";
import { useCallback, useEffect, useState } from "react";
import { Button, Modal, ModalContent, ModalOverlay, Stack, Text } from "@chakra-ui/react";
import { AppHeader, AppScreen, ScreenBody } from "@/components/ui";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { useTankBalance } from "./useTankBalance";
import { GasTankShortcut } from "./GasTankShortcut";

type HomeProps = { accounts: Account[]; accountId: string; hidden: boolean };

// Keep modal focus off the address actions when the activity row unmounts.
function focusDetailHeading(heading: HTMLHeadingElement | null) {
  heading?.focus({ preventScroll: true });
}

export function GasTankHome(props: HomeProps) {
  const seeds = useTankSeeds();
  const [open, setOpen] = useState(false);
  const [topUpFor, setTopUpFor] = useState<string>();
  const [creating, setCreating] = useState(false);
  const seedId = seeds.loading ? undefined : creating ? null : seeds.active ?? null;
  useEffect(() => {
    if (!open || (seedId && topUpFor && seedId !== topUpFor && !seeds.saving)) setTopUpFor(undefined);
  }, [open, topUpFor, seedId, seeds.saving]);
  const choose = async (id?: string) => {
    // The phrase-only writer publishes group metadata before vault persistence.
    // Wait for its acknowledgement before reading the newly derived address.
    if (!id) setCreating(true);
    const chosen = await seeds.choose(id);
    if (!id) setCreating(false);
    if (chosen) setTopUpFor(chosen);
  };
  return <TankBalance key={seedId ?? String(seedId)} {...props} {...{seedId, seeds, open, setOpen, choose, topUpFor, setTopUpFor}} />;
}

type TankProps = HomeProps & {
  seedId: string | null | undefined; seeds: ReturnType<typeof useTankSeeds>;
  open: boolean; setOpen: (open: boolean) => void; choose: (id?: string) => Promise<void>;
  topUpFor?: string; setTopUpFor: (id?: string) => void;
};
function TankBalance(props: TankProps) {
  const tank = useTankBalance(props.accountId, props.seedId);
  return <TankView key={props.accountId} {...props} {...tank} />;
}

function TankView({ accountId, accounts, hidden, balance, balanceError, refreshBalance,
  seedId, seeds, open, setOpen, choose, topUpFor, setTopUpFor }: TankProps & ReturnType<typeof useTankBalance>) {
  const [revision, refreshHistory] = useState(0);
  const refresh = useCallback(() => { refreshHistory(n => n + 1); refreshBalance(); }, [refreshBalance]);
  const [page, setPage] = useState("home");
  const [rows, setRows] = useState<TankRow[]>([]);
  const [historyError, setHistoryError] = useState<boolean>();
  const recent = useTankEntries(rows, accounts);
  const detail = recent.find(row => row.id === page);
  const pending = rows.some(isPending);
  useEffect(() => {
    if (!open || !pending) return;
    const timer = setTimeout(refresh, 8000);
    return () => clearTimeout(timer);
  }, [open, pending, revision, refresh]);
  useEffect(() => {
    if (!open || !seedId) return;
    let current = true;
    const load = async () => {
      try {
        const response = await chrome.runtime.sendMessage({ type: "gasTankWithdrawal", action: "history", accountId });
        if (!response?.success) throw new Error();
        if (current) { setRows(response.rows); setHistoryError(false); }
      } catch { if (current) setHistoryError(true); }
    };
    void load();
    const changed = (event: { type: string; txId?: string }) => {
      if (event.type === "txHistoryUpdated") refresh();
    };
    chrome.runtime.onMessage.addListener(changed);
    return () => { current = false; chrome.runtime.onMessage.removeListener(changed); };
  }, [open, accountId, revision, refresh, seedId]);
  const back = () => { setTopUpFor(); setPage("home"); };
  const close = () => { back(); setOpen(false); };
  const submitted = () => { back(); refresh(); };
  const [minimum, setMinimum] = useState<string>();
  useEffect(() => {
    if (!open) return;
    let current = true;
    const load = () => { void refillSize().then(value => { if (current) setMinimum(value); }); };
    const changed = (changes: Record<string, unknown>, area: string) => {
      if (area === "local" && changes.gasTankRefillUsd) load();
    };
    load();
    chrome.storage.onChanged.addListener(changed);
    return () => { current = false; chrome.storage.onChanged.removeListener(changed); };
  }, [open]);
  const refill = page === "refill";
  const guide = page === "how" || page === "refill-guide";
  const empty = balance === 0n && !rows.length && (!seedId || historyError === false);
  const picking = page === "seeds";
  const start = (withdraw: boolean) => {
    if (withdraw) setPage("withdraw");
    else if (!seedId) void choose();
    else if (empty && seeds.groups.length > 1) setPage("seeds");
    else setTopUpFor(seedId);
  };
  const display = balance == null ? (balance === null ? "—" : "…")
    : formatUsd(balance < 10_000n ? 0 : Number(balance) / 1_000_000);
  return <>
    <GasTankShortcut hidden={hidden} balance={display}
      onOpen={() => { setOpen(true); refresh(); }} />
    <Modal isOpen={open} onClose={close} size="full" motionPreset="none">
      <ModalOverlay />
      <ModalContent my={0} h="100%" maxW="480px" aria-label="Gas Tank">
        {seedId && topUpFor === seedId && balance != null ? <TopUp seedId={seedId} accountId={accountId} accounts={accounts}
          balance={balance} back={() => { setTopUpFor(); setPage(empty && seeds.groups.length > 1 ? "seeds" : "home"); }} submitted={submitted} /> :
          page === "withdraw" && balance != null ? <Withdrawal seedId={seedId ?? undefined} accountId={accountId} accounts={accounts}
          balance={balance} back={back} submitted={submitted} /> : <AppScreen>
          <AppHeader title={picking ? "Choose a seed phrase" : guide ? "How Gas Tank works" : refill ? "Refill amount" : detail ? "Transaction details" : "Gas Tank"}
            headingRef={detail ? focusDetailHeading : undefined}
            onBack={page === "refill-guide" ? () => setPage("refill") : picking || detail || guide || refill ? back : close}
            trailing={!picking && !guide && !detail && !empty && (refill || !!balance || !!rows.length) && <Button variant="link" size="xs" color="accent.highlight" px={2} h="44px"
              onClick={() => setPage(refill ? "refill-guide" : "how")}>How it works?</Button>} />
          <ScreenBody key={page} pt={3}>
            <Stack spacing={3} minH="100%">
              {picking ? <TankSeeds seeds={seeds} onPick={choose} /> : guide ? <><Stack flex={1}/><GasTankGuide/><Stack flex={3}/></> :
                refill && minimum ? <RefillAmount amount={minimum} onSelect={async amount => {
                  setMinimum(await saveRefillSize(amount));
                  back();
                }}/> : detail ? <TransactionDetails row={detail}/> : <>
                <TankOverview showGuide={empty} createsSeed={seedId === null} display={display} recent={recent}
                  refill={!!balance && minimum && <RefillSetting amount={minimum} open={()=>setPage("refill")}/>}
                  start={start} select={id => setPage(String(id))}
                  disabled={balance == null || seeds.saving || (!!seedId && balance === 0n && historyError !== false)} canWithdraw={!!balance && !rows.some(row => !row.kind && isPending(row))}/>
                {seeds.error && <Text role="alert" color="status.error.emphasis" fontSize="sm">{seeds.error}</Text>}
                {(balance === null || historyError) && <>
                  <Text role="alert">{balanceError ?? "Couldn’t refresh Gas Tank."}</Text>
                  <Button onClick={refresh}>Retry</Button>
                </>}
              </>}
            </Stack>
          </ScreenBody>
        </AppScreen>}
      </ModalContent>
    </Modal>
  </>;
}
