import { fundingGroup } from "./members";
import { TankSeeds } from "./TankSeeds";
import { useTankSeeds } from "./useTankSeeds";
import { tankKey, type NamedTank } from "@/chrome/gasTank/registry";
import { TankSwitcher } from "./TankSwitcher";
import { TankEditor } from "./TankEditor";
import { AccountsRow, TankAccounts } from "./TankAccounts";
import { eligibleTankAccount } from "@/constants/gasTank";
import type { Account } from "@/chrome/types";
import { storedRefillSize } from "@/chrome/gasTank/refillPreference";
import { RefillAmount, RefillSetting } from "./RefillAmount";
import { Withdrawal } from "./Withdrawal";
import { isPending, useTankEntries, type TankRow } from "./useTankEntries";
import { GasTankGuide, TankOverview, TransactionDetails } from "./TankOverview";
import { TopUp } from "./TopUp";
import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, Modal, ModalContent, ModalOverlay, Stack, Text } from "@chakra-ui/react";
import { AppHeader, AppScreen, ScreenBody } from "@/components/ui";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { useTankBalance } from "./useTankBalance";
import { GasTankShortcut } from "./GasTankShortcut";

type HomeProps = { accounts: Account[]; accountId: string; hidden: boolean };

// Keep modal focus off the address actions when the activity row unmounts.
function focusDetailHeading(heading: HTMLHeadingElement | null) {
  heading?.focus({ preventScroll: true });
}

export function GasTankHome({ accounts, activeAccount, master, privateMode, hidden }: {
  accounts: Account[]; activeAccount: Account | null; master: boolean; privateMode: boolean; hidden: boolean;
}) {
  const [open, setOpen] = useState(false);
  const eligible = eligibleTankAccount(activeAccount);
  // The worker needs an eligible account for shared tank reads. Only the
  // selected account's own assignment may appear in the header.
  const reader = eligible ? activeAccount : accounts.find(eligibleTankAccount);
  if (master && reader) {
    return <ManagedTank accounts={accounts} accountId={reader.id} hidden={hidden}
      assignedAddress={eligible && !privateMode ? activeAccount.address : undefined} />;
  }
  const close = () => setOpen(false);
  return <>
    <GasTankShortcut hidden={hidden} onOpen={() => setOpen(true)} />
    <Modal isOpen={open} onClose={close} size="full" motionPreset="none">
      <ModalOverlay />
      <ModalContent my={0} h="100%" maxW="480px" aria-label="Gas Tank">
        <AppScreen>
          <AppHeader title="Gas Tank" onBack={close} />
          <ScreenBody>
            <Stack spacing={4}>
              {!master && (
                <Text fontSize="sm" color="fg.secondary">
                  Unlock with your master password to manage Gas Tank.
                </Text>
              )}
              <GasTankGuide />
            </Stack>
          </ScreenBody>
        </AppScreen>
      </ModalContent>
    </Modal>
  </>;
}

function ManagedTank({ assignedAddress, ...props }: HomeProps & { assignedAddress?: string }) {
  const seeds = useTankSeeds();
  const [open, setOpen] = useState(false);
  const [topUpFor, setTopUpFor] = useState<string>();
  const [withdrawFor, setWithdrawFor] = useState<string>();
  const [creating, setCreating] = useState(false);
  const address = assignedAddress?.toLowerCase();
  const grant = address && seeds.registry?.grants?.[address];
  const assigned = grant && seeds.tanks.find(t => tankKey(t) === tankKey(grant));
  // A different window may change the global selection. Keep the original
  // form mounted, but require its exact tank to be active before proceeding.
  const draft = topUpFor ?? withdrawFor;
  const pinned = draft && seeds.tanks.some(t => tankKey(t) === draft) ? draft : undefined;
  const tankId = seeds.loading ? undefined : creating ? null : open ? pinned ?? seeds.active ?? null : assigned ? tankKey(assigned) : null;
  async function show() {
    if (assigned && seeds.active !== tankKey(assigned)) await seeds.choose(assigned.group, assigned.index);
    setOpen(true);
  }
  useEffect(() => {
    if (!open || (draft && !pinned && !seeds.loading && !seeds.saving)) {
      setTopUpFor(undefined);
      setWithdrawFor(undefined);
    }
  }, [open, draft, pinned, seeds.loading, seeds.saving]);
  const choose = async (id?: string) => {
    // The phrase-only writer publishes group metadata before vault persistence.
    // Wait for its acknowledgement before reading the newly derived address.
    if (!id) setCreating(true);
    const chosen = await seeds.choose(id);
    if (!id) setCreating(false);
    if (chosen) setTopUpFor(chosen);
  };
  return <TankBalance key={tankId ?? String(tankId)} {...props} {...{tankId, seeds, open, show, setOpen, choose, topUpFor, setTopUpFor, withdrawFor, setWithdrawFor}} />;
}

type TankProps = HomeProps & {
  tankId: string | null | undefined; seeds: ReturnType<typeof useTankSeeds>;
  open: boolean; show: () => Promise<void>; setOpen: (open: boolean) => void; choose: (id?: string) => Promise<void>;
  withdrawFor?: string; setWithdrawFor: (id?: string) => void;
  topUpFor?: string; setTopUpFor: (id?: string) => void;
};
function TankBalance(props: TankProps) {
  const tank = useTankBalance(props.accountId, props.tankId);
  return <TankView key={props.accountId} {...props} {...tank} />;
}

function TankView({ accountId, accounts, hidden, balance, balanceError, refreshBalance,
  tankId, seeds, open, show, setOpen, choose, topUpFor, setTopUpFor, withdrawFor, setWithdrawFor }: TankProps & ReturnType<typeof useTankBalance>) {
  const [revision, refreshHistory] = useState(0);
  const refresh = useCallback(() => { refreshHistory(n => n + 1); refreshBalance(); }, [refreshBalance]);
  const dialog = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState("home");
  const [editing, setEditing] = useState<NamedTank>();
  const currentTank = seeds.tanks.find(t => tankKey(t) === tankId);
  const edit = (tank?: NamedTank) => { seeds.clearError(); setEditing(tank); setPage("edit"); };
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
    if (!open || !tankId) return;
    let current = true;
    const load = async () => {
      try {
        const response = await chrome.runtime.sendMessage({ type: "gasTankWithdrawal", action: "history", accountId, tankId });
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
  }, [open, accountId, revision, refresh, tankId]);
  const back = () => { seeds.clearError(); setWithdrawFor(); setTopUpFor(); setPage("home"); };
  const close = () => { back(); setOpen(false); };
  const submitted = () => { back(); refresh(); };
  const minimum = storedRefillSize(currentTank?.refillUsd);
  const refill = page === "refill";
  const guide = page === "how" || page === "refill-guide";
  const empty = balance === 0n && !rows.length && (!tankId || historyError === false);
  const picking = page === "seeds";
  const tankName = seeds.tanks.length > 1 ? currentTank?.name : undefined;
  const group = currentTank && seeds.registry && fundingGroup(accounts, currentTank, seeds.registry);
  const start = (withdraw: boolean) => {
    if (withdraw && tankId) { setWithdrawFor(tankId); setPage("withdraw"); }
    else if (!tankId) void choose();
    else if (empty && seeds.groups.length > 1 && !seeds.registry?.active && !group?.first) setPage("seeds");
    else setTopUpFor(tankId);
  };
  const display = balance == null ? (balance === null ? "—" : "…")
    : formatUsd(balance < 10_000n ? 0 : Number(balance) / 1_000_000);
  return <>
    <GasTankShortcut hidden={hidden} balance={tankId ? display : undefined}
      onOpen={() => { void show(); if (tankId) refresh(); }} />
    <Modal isOpen={open} onClose={seeds.saving ? () => {} : page === "home" && !topUpFor ? close : back} size="full" motionPreset="none">
      <ModalOverlay />
      <ModalContent ref={dialog} my={0} h="100%" maxW="480px" aria-label="Gas Tank">
        {page === "edit" ? <TankEditor seeds={seeds} tank={editing} back={back}/> :
          page === "accounts" && currentTank ? <TankAccounts seeds={seeds} accounts={accounts} tank={currentTank} back={back}/> :
          tankId && group && topUpFor === tankId && balance != null ? <TopUp tankName={tankName} group={group} tankId={tankId} accountId={accountId} accounts={accounts}
          balance={balance} back={() => { setTopUpFor(); setPage("home"); }} submitted={submitted} /> :
          page === "withdraw" && group && balance != null ? <Withdrawal tankName={tankName} group={group} tankId={tankId ?? undefined} accountId={accountId} accounts={accounts}
          balance={balance} back={back} submitted={submitted} /> : <AppScreen>
          <AppHeader title={picking ? "Choose a seed phrase" : guide ? "How Gas Tank works" : refill ? "Refill amount" : detail ? "Transaction details" : <TankSwitcher dialog={dialog} seeds={seeds} accountId={accountId} display={display} edit={edit}/>}
            headingRef={detail ? focusDetailHeading : undefined}
            onBack={page === "refill-guide" ? () => setPage("refill") : picking || detail || guide || refill ? back : close}
            trailing={!picking && !guide && !detail && !empty && (refill || !!balance || !!rows.length) && <Button variant="link" size="xs" color="accent.highlight" px={2} h="44px"
              onClick={() => setPage(refill ? "refill-guide" : "how")}>How it works?</Button>} />
          <ScreenBody key={page} pt={3}>
            <Stack spacing={3} minH="100%">
              {picking ? <TankSeeds seeds={seeds} onPick={choose} /> : guide ? <><Stack flex={1}/><GasTankGuide/><Stack flex={3}/></> :
                refill ? <RefillAmount amount={minimum} onSelect={async amount => {
                  const result = await chrome.runtime.sendMessage({ type: "gasTankSelection", action: "refill", tankId, amount });
                  if (!result?.success) throw Error("Couldn’t save refill amount");
                  back();
                }}/> : detail ? <TransactionDetails tankName={tankName} row={detail}/> : <>
                <TankOverview showGuide={empty} createsSeed={tankId === null} display={display} recent={recent}
                  refill={currentTank && <Box bg="surface.raised" borderWidth="1px" borderRadius="xl" overflow="hidden">
                    <AccountsRow seeds={seeds} tank={currentTank} accounts={accounts} open={() => setPage("accounts")}/>
                    {!!balance && <Box borderTopWidth="1px" borderColor="border.subtle">
                      <RefillSetting amount={minimum} open={()=>setPage("refill")}/>
                    </Box>}
                  </Box>}
                  start={start} select={id => setPage(String(id))}
                  disabled={balance == null || seeds.saving || (!!tankId && balance === 0n && historyError !== false)} canWithdraw={!!balance && !rows.some(row => !row.kind && isPending(row))}/>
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
    {open && currentTank && (topUpFor || withdrawFor) && seeds.active !== tankId &&
      <Modal isOpen onClose={seeds.saving ? () => {} : back} isCentered size="xs" motionPreset="none">
        <ModalOverlay/>
        <ModalContent p={4} mx={4} bg="surface.raised" borderRadius="xl">
          <Stack spacing={3}>
            <Text fontWeight="semibold">Gas Tank changed</Text>
            <Text fontSize="sm" overflowWrap="anywhere">Switch back to {currentTank.name} to continue where you left off.</Text>
            {seeds.error && <Text role="alert" fontSize="sm">{seeds.error}</Text>}
            <Button variant="brand" isLoading={seeds.saving} onClick={() => void seeds.choose(currentTank.group,currentTank.index)}>Switch back</Button>
            <Button variant="secondary" isDisabled={seeds.saving} onClick={back}>Discard changes</Button>
          </Stack>
        </ModalContent>
      </Modal>}
  </>;
}
