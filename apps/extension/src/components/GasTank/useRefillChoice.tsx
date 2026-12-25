import { readRegistry, type TankRegistry } from "@/chrome/gasTank/registry";
import { formatUnits } from "viem";
import { refillFeeHint } from "@/constants/refillAmount";
import { MAINNET_CHAIN_REGISTRY } from "@/constants/chainRegistry";
import { useContext, useEffect, useRef, useState } from "react";
import { Box, Button } from "@chakra-ui/react";
import type { PendingTxRequest } from "@/chrome/requests/pendingTxStorage";
import type { GasOverrides } from "@/chrome/txHandlers";
import { canRefill, maximumGasCost, refillCoverage, type GroupReview } from "@/constants/gasTank";
import { FeeBalance, FeeFundingContext } from "../FeePayment/FeePaymentSelector";
import { Fuel } from "./TankOverview";

export function RefreshQuoteButton({ onClick }: { onClick: () => void }) {
  return <Button type="button" variant="secondary" size="xs" h="32px" px={3} flexShrink={0}
    borderWidth="1px" borderColor="border.default" mr={3} onClick={onClick}>
    Retry
  </Button>;
}

type Quote = {tankName?:string; maximum:string; enlarged:boolean; nativeBalance:string; refillWei:string; baseGasCap?:string; quoteId:string; expiresAt:number; cost:string; balance:string; usd:string; fee:string};
export function useRefillChoice(p:PendingTxRequest, disabled:boolean, payment:string, gas:GasOverrides | null, group?:GroupReview) {
  const fixture = useContext(FeeFundingContext);
  const [chosen, select] = useState<string>();
  const [quote, setQuote] = useState<Quote>();
  const [error, setError] = useState<string>();
  const [balance, setBalance] = useState<{ scope: string; amount: string | null; minimum?: string; tankName?: string }>();
  const reading = useRef<number>();
  const prefetch = useRef<{ id: number; scope: string; maximum: string; result: ReturnType<typeof fetchQuote> }>();
  const generation = useRef(0);
  const chain = MAINNET_CHAIN_REGISTRY.find(c => c.chainId === p.tx.chainId);
  const sender = p.tx.from?.toLowerCase();
  const scope = JSON.stringify([p.id, p.accountId, p.tx.from, p.tx.chainId, group]);
  const displayBalance = balance?.scope === scope ? balance.amount : undefined;
  const eligible = !disabled && canRefill(p);
  const selected = chosen === scope && eligible && payment === "native";

  useEffect(() => {
    select(undefined);
    setQuote(undefined);
    setError(undefined);
    setBalance(undefined);
    if (!eligible || fixture) return;
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local") return;
      const groups = changes.seedGroups;
      const ids = (list: { id: string }[] = []) => JSON.stringify(list.map(group => group.id));
      const state = (registry?: TankRegistry) => {
        const grant = registry?.grants?.[sender];
        const entry = grant && registry?.entries.find(e => e.group === grant.group && e.index === grant.index);
        return JSON.stringify([grant, entry?.refillUsd, entry?.name, !!grant && (registry?.entries.length ?? 0) > 1]);
      };
      const tanks = changes.gasTanks;
      if ((!tanks || state(tanks.oldValue) === state(tanks.newValue)) &&
          (!groups || ids(groups.oldValue) === ids(groups.newValue))) return;
      // A new grant can arrive just after Allow resolves. Do not clear that selection.
      if (!groups && !tanks?.oldValue?.grants?.[sender] && tanks?.newValue?.grants?.[sender]) {
        setBalance(undefined);
        return;
      }
      generation.current++;
      prefetch.current = undefined;
      reading.current = undefined;
      select(undefined);
      setQuote(undefined);
      setBalance(undefined);
      setError("Gas Tank changed.");
    };
    chrome.storage.onChanged.addListener(changed);
    return () => { generation.current++; chrome.storage.onChanged.removeListener(changed); };
  }, [scope, eligible, fixture, sender]);

  useEffect(() => {
    if (payment !== "native") select(undefined);
  }, [payment]);
  useEffect(() => {
    if (!quote) return;
    const timer = setTimeout(() => { setQuote(undefined); setError("Relay quote expired"); },
      Math.max(0,quote.expiresAt-Date.now()));
    return () => clearTimeout(timer);
  }, [quote]);

  const maximumGasWei = gas ? maximumGasCost(gas).toString() : undefined;
  function fetchQuote(maximumGasWei: string, automatic = false) {
    return chrome.runtime.sendMessage({type:"quoteGasTankRefill", txId:p.id, group, maximumGasWei, automatic})
      .catch(() => null);
  }

  // Opening the picker alone only reads USDC. A confirmed zero native
  // balance lets the worker prepare the destination while that read runs.
  async function showBalance(prepare = false) {
    if (quote || selected || displayBalance !== undefined) return;
    const id = generation.current;
    async function startQuote() {
      if (!prepare || maximumGasWei === undefined || prefetch.current?.id === id) return;
      const registry = await readRegistry().catch(() => undefined);
      if (!registry?.grants?.[sender] || id !== generation.current || prefetch.current?.id === id) return;
      prefetch.current = { id, scope, maximum: maximumGasWei, result: fetchQuote(maximumGasWei, true) };
    }
    if (reading.current === id) return startQuote();
    reading.current = id;
    const finish = (amount: string | null, minimum?: string, tankName?: string) => {
      if (reading.current !== id) return;
      reading.current = undefined;
      if (id !== generation.current) return;
      if (amount === null || !minimum || Number(amount) < Number(minimum)) prefetch.current = undefined;
      setBalance({ scope, amount, minimum, tankName });
    };
    // Allow the eight-second USDC read plus worker setup.
    const timeout = setTimeout(() => finish(null), 10_000);
    const balanceRead = chrome.runtime.sendMessage({type:"getGasTankBalance", accountId:p.accountId, forReview:true}).catch(()=>null);
    void startQuote();
    const response = await balanceRead;
    clearTimeout(timeout);
    finish(response?.success && /^\d{1,78}$/.test(response.balance)
      ? formatUnits(BigInt(response.balance), 6) : null, response?.minimum, response?.tankName);
  }

  // Switching from a fee token can remount the native gas estimator. Wait
  // for its first estimate so the initial quote covers the actual shortfall.
  const request = selected && !fixture && !quote && !error && maximumGasWei !== undefined;
  useEffect(() => {
    if (!request) return;
    const pending = prefetch.current;
    prefetch.current = undefined;
    const reuse = pending?.id === generation.current && pending.scope === scope && pending.maximum === maximumGasWei;
    const id = ++generation.current;
    const result = reuse ? pending.result : fetchQuote(maximumGasWei);
    void result.then(response => {
      if (id !== generation.current) return;
      if (response?.success) {
        setQuote(response);
        setBalance(previous => ({ scope, amount: response.balance, tankName:response.tankName, minimum: previous?.minimum }));
      } else {
        const reason = response?.error ?? (response?.pending ? "A refill is already in progress" : "Relay quote unavailable");
        setError(reason.replace(/ (?:Refresh the quote|Try again)\.$/, ""));
      }
    });
    return () => { generation.current++; };
  }, [request, scope]);

  const insufficient = quote && Number(quote.cost) > Number(quote.balance);
  const coverage = quote && gas && (quote.enlarged && quote.maximum !== maximumGasWei ? "Gas costs changed"
    : refillCoverage(BigInt(quote.nativeBalance), BigInt(p.tx.value || "0x0"), BigInt(quote.refillWei), gas, maximumGasCost(gas)));
  const ready = !!quote && !!gas && !coverage && !insufficient && Date.now() < quote.expiresAt;
  const blocked = selected && !ready;
  const waiting = blocked && !error && (!gas || request);
  const reason = error ?? (!gas ? "Waiting for gas estimate" : coverage || (insufficient
    ? "Insufficient balance · $" + (Math.ceil(Number(quote.cost)*100)/100).toFixed(2) + " needed"
    : request ? "Checking refill…" : "Relay quote expired"));
  function retry() { setError(undefined); setQuote(undefined); }
  const label = quote?.tankName ?? (balance?.scope === scope ? balance.tankName : undefined) ?? "Gas Tank";
  const funding = fixture ?? (eligible ? {
    sender: { accountId: p.accountId!, address: sender, scope:JSON.stringify([p.id,p.accountId,sender,p.tx.chainId]) },
    choice: {
      id:"gas-tank", label:ready && quote.enlarged ? label + " · $" + quote.usd : label,
      isSelected:selected, isDisabled:blocked,
      icon:<Box color="accent.highlight" display="flex" justifyContent="center" w="24px"><Fuel/></Box>,
      description: !blocked && displayBalance != null ? <FeeBalance>${Number(displayBalance).toFixed(2)}</FeeBalance> : undefined,
      unavailable: blocked ? { reason, action: !waiting && <RefreshQuoteButton onClick={retry} /> } : undefined,
    },
    waiting,
    onSelect: (active:boolean) => {
      if (!active) prefetch.current = undefined;
      select(active ? scope : undefined);
      if (active && !ready) retry();
    },
    coversMinimum: displayBalance === undefined ? undefined : Number(displayBalance) >= Number(balance?.minimum),
    quoteInsufficient: insufficient,
    loadBalance: showBalance,
    feeHint: ready && chain ? refillFeeHint(quote, chain.nativeCurrency.symbol, chain.name) : undefined,
  } : null);
  return { funding, blocked, reason:blocked ? reason : undefined, quoteId:selected && ready ? quote.quoteId : undefined };
}
