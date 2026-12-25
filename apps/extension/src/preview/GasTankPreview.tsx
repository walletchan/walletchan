import { RefillAmount, RefillSetting } from "@/components/GasTank/RefillAmount";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Box, Button, Flex, Stack, Text } from "@chakra-ui/react";
import { AppHeader, AppScreen, ScreenBody } from "@/components/ui";
import { Fuel, GasTankGuide, Row, TankOverview, TransactionDetails, type Entry } from "@/components/GasTank/TankOverview";
export { Fuel } from "@/components/GasTank/TankOverview";
import { GasTankFundingPreview } from "./GasTankFundingPreview";
import { previewAssets } from "./previewAssets";

const { chains } = previewAssets;
const label = { fontSize: "sm", color: "fg.secondary", fontWeight: "medium" };
const card = { bg: "surface.raised", borderWidth: "1px", borderColor: "border.default", borderRadius: "xl", overflow: "hidden" };
// Synthetic destination hashes for the offline preview.
const withdrawalTx = { chainId: 8453, network: "Base", destinationHash: "0x" + "ef".repeat(32) };
const arbitrum = { chainId: 42161, destinationHash: "0x" + "ab".repeat(32), network: "Arbitrum", icon: chains.arbitrum, eth: "0.000636", fee: 0.027 };
const history: Entry[] = [
  { id: -1, delta: -1.027, account: "Trading", time: "Today", gas: arbitrum },
  { id: -2, delta: -0.153, account: "Main wallet", time: "Yesterday",
    gas: { chainId: 10, destinationHash: "0x" + "cd".repeat(32), network: "Optimism", icon: "/chainIcons/optimism.svg", eth: "0.000083", fee: 0.023 } },
  { id: -3, delta: 26, account: "Main wallet", time: "Dec 21" },
];

const transferIssues: Entry[] = [
  { id: -4, delta: -5, account: "Trading", time: "Just now", outcome: "Failed" },
  { id: -5, delta: 12, account: "Main wallet", time: "Today", outcome: "Refunded", source: "12 USDC", sourceChainId:42161,
    sourceHash:"0x"+"cd".repeat(32), refundHash:"0x"+"ab".repeat(32),
    refund:{hash:"0x"+"ab".repeat(32),amount:"11.97",symbol:"USDC"} },
  { id: -6, delta: 10, account: "Main wallet", time: "Today", outcome: "Failed" },
];

export function GasTankPreview({ scenario, onExit }: { scenario: string; onExit?: () => void }) {
  const issues = scenario === "transfer-issues";
  const [page, go] = useState(issues ? "overview" : scenario);
  const [balance, setBalance] = useState(scenario === "empty" ? 0 : 24.82);
  const [minimum, setMinimum] = useState("1.00");
  const [recent, setRecent] = useState<Entry[]>(scenario === "empty" ? [] : issues ? [...transferIssues, ...history] : history);
  const [selectedId, select] = useState<Entry["id"]>(-1);
  const nextId = useRef(0);
  const timers = useRef(new Set<number>());
  useEffect(() => {
    const active = timers.current;
    return () => active.forEach(timer => window.clearTimeout(timer));
  }, []);

  function record(entry: Omit<Entry, "id" | "time">) {
    const id = nextId.current++;
    const { delta, pending } = entry;
    setRecent(rows => [{ ...entry, id, time: "Just now" }, ...rows]);
    const credit = () => setBalance(b => Number((b + delta).toFixed(6)));
    if (!pending) return credit();

    // Preview only. Live activity must reconcile the actual Base USDC credit.
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      credit();
      setRecent(rows => rows.map(row => row.id === id ? { ...row, pending: undefined } : row));
    }, pending === "bridge" ? 5000 : 3000);
    timers.current.add(timer);
  }
  const home = () => go("overview");
  const isHome = page === "overview" || page === "empty";
  const hasActivity = recent.length > 0;
  const showGuide = isHome && balance === 0 && !hasActivity;
  const start = (out: boolean) => go(out ? "withdraw" : "new");
  let title = "Gas Tank";
  let back: (() => void) | undefined = home;
  let content: ReactNode;
  if (page === "how-it-works" || page === "refill-guide") {
    if (page === "refill-guide") back = () => go("refill");
    title = "How Gas Tank works";
    content = (
      <>
        <Box flex={1} />
        <GasTankGuide />
        <Box flex={3} />
      </>
    );
  } else if (page === "settings") {
    title = "Wallet settings";
    back = undefined;
    content = <Box {...card}>
      <Row icon={<Fuel/>} title="Gas Tank" sub="Pay for gas with USDC on Base" end={"$"+balance.toFixed(2)} click={home}/>
    </Box>;
  } else if (isHome) {
    back = onExit ?? (() => go("settings"));
    content = <TankOverview showGuide={showGuide} display={"$" + balance.toFixed(2)} canWithdraw={balance > 0}
      recent={recent} start={start} select={id => { select(id); go("history"); }}
      refill={balance > 0 && <RefillSetting amount={minimum} open={()=>go("refill")}/>} />;
  } else if (["top-up", "new", "withdraw", "swap", "bridge"].includes(page)) {
    return <GasTankFundingPreview scenario={page} balance={balance} back={home}
      finish={(delta, amount, name, pending, source) => {
        record({ delta, account: name, pending, source, hash: delta < 0 ? withdrawalTx.destinationHash : undefined, fee: delta < 0 ? String(Math.round((-delta - Number(amount)) * 1e6)) : undefined, withdrawn: delta < 0 ? amount : undefined });
        home();
      }}/>
  } else if(page==="refill"){
    title="Refill amount";
    content=<RefillAmount amount={minimum} onSelect={async option => {setMinimum(option); home();}}/>;
  } else if(page==="history"){
    title="Transaction details";
    content=<TransactionDetails row={recent.find(row => row.id === selectedId) ?? history[0]} />;
  }
  return <AppScreen>
    <AppHeader title={title} onBack={back} trailing={!showGuide && (isHome || page === "refill") && (
      <Button variant="link" size="xs" color="accent.highlight" px={2} h="44px"
        onClick={() => go(page === "refill" ? "refill-guide" : "how-it-works")}>How it works?</Button>
    )} />
    <ScreenBody key={page} pt={3}>
      <Stack spacing={3} minH="100%">
        {content}
      </Stack>
    </ScreenBody>
  </AppScreen>;
}
