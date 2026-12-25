import { fundingGroup } from "@/components/GasTank/members";
import { useRef, useState } from "react";
import { formatUnits } from "viem";
import { truncateAddress } from "@/lib/addressUtils";
import { FundingForm } from "@/components/GasTank/TopUp";
import { Withdrawal } from "@/components/GasTank/Withdrawal";
import { BridgeChainTokenPickerScreen } from "@/components/Swap/BridgeChainTokenPickerScreen";
import { previewAccounts } from "./fixtures";
import { previewAssets } from "./previewAssets";
import { previewPortfolioResponse } from "./portfolioScenarioFixtures";

const wallets = previewAccounts.filter(a => a.type === "privateKey" || a.type === "seedPhrase");
const tank = {group:"preview",index:0};
const group = fundingGroup(wallets, tank, {entries:[], grants:{
  [wallets[0].address.toLowerCase()]: {...tank,revision:"preview"},
}});
const [eth, usdc] = previewPortfolioResponse.tokens;
const assets = [
  usdc, eth,
  { ...eth, chainId: 42161, balance: "0.18", balanceFormatted: "0.18", valueUsd: 314.94 },
  { ...eth, chainId: 1, balance: "0.42", balanceFormatted: "0.42", valueUsd: 734.87 },
];
export function GasTankFundingPreview({ scenario, balance, back, finish }: {
  scenario: string;
  balance: number;
  back: () => void;
  finish: (delta: number, amount: string, name: string, pending?: "bridge" | "swap", source?: string) => void;
}) {
  const [index, setIndex] = useState(scenario === "bridge" ? 2 : scenario === "swap" ? 1 : 0);
  const [owner, setOwner] = useState(wallets[0]);
  const [edited, setEdited] = useState(false);
  const common = { group, accounts: previewAccounts, accountId: wallets[0].id, balance: BigInt(Math.round(balance * 1e6)), back };
  if (scenario === "withdraw") return <Withdrawal {...common} initialAmount="5"
    submitted={(amount, address, fee) => {
      if (!amount || !address) return back();
      const account = previewAccounts.find(a => a.address.toLowerCase() === address.toLowerCase());
      finish(-Number(amount) - Number(fee), amount, account?.displayName || truncateAddress(address));
    }}/>;
  return <FundingForm {...common} key={index + owner.id} wallets={wallets} owner={owner}
    select={id => setOwner(wallets.find(a => a.id === id)!)} asset={assets[index]}
    initialAmount={edited || scenario === "new" ? "" : index ? "0.01" : "10"}
    picker={close => <FundingTokenPicker selected={assets[index]} onClose={close} onPick={i => {setEdited(true);setIndex(i);close();}}/>}
    submitted={(q, payer, asset) => {
      if (!q || !asset) return back();
      const amount = formatUnits(BigInt(q.output), 6);
      finish(Number(amount), amount, payer?.displayName ?? "wallet", q.kind === "direct" ? undefined : q.kind,
        q.kind === "direct" ? undefined : formatUnits(BigInt(q.amount), asset.decimals) + " " + asset.symbol);
    }} />;
}

const chains = [
  { chainId: 1, name: "Ethereum", icon: previewAssets.chains.ethereum },
  { chainId: 8453, name: "Base", icon: previewAssets.chains.base },
  { chainId: 42161, name: "Arbitrum", icon: previewAssets.chains.arbitrum },
];
const totals = new Map(chains.map(({ chainId }) => [chainId, assets.reduce(
  (sum, token) => sum + (token.chainId === chainId ? token.valueUsd ?? 0 : 0), 0,
)]));
const funded = new Set(totals.keys());

// Use Swap's picker with offline holdings, without its network and RPC lookups.
function FundingTokenPicker({ selected, onClose, onPick }: {
  selected: typeof eth;
  onClose: () => void;
  onPick: (index: number) => void;
}) {
  const [panel, setPanel] = useState<"tokens" | "chains">("tokens");
  const [chainId, setChainId] = useState(selected.chainId);
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const chain = chains.find(c => c.chainId === chainId)!;
  const term = search.trim().toLowerCase();
  const holdings = assets.filter(token => token.chainId === chainId &&
    [token.symbol, token.name, token.contractAddress].some(field => field?.toLowerCase().includes(term))
  ).sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));

  return <BridgeChainTokenPickerScreen
    mode="sell" panel={panel} backLabel="Back to Top up"
    onBack={() => panel === "chains" ? setPanel("tokens") : onClose()}
    tokenSearch={search} onTokenSearchChange={setSearch} tokenSearchRef={input}
    chains={chains} chainsLoading={false} chainTotals={totals} fundedChainIds={funded}
    currentChain={chain} currentChainId={chainId} currentChainName={chain.name}
    onOpenChainPicker={() => setPanel("chains")}
    onSelectChain={id => { setChainId(id); setSearch(""); setPanel("tokens"); }}
    visibleHoldings={holdings} remainingTokens={[]}
    navigation={{ previous: false, next: false, change: () => {} }}
    customLoading={false} tokensLoading={false} tokensStale={false}
    isSelectedToken={token => token === selected}
    resolveLogo={url => url === usdc.logoUrl ? previewAssets.tokens.usdc : url}
    onSelectToken={token => {
      const next = assets.indexOf(token);
      if (next >= 0) onPick(next);
    }}
  />;
}
