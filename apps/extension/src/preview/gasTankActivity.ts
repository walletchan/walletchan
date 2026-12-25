import { groupValue, type GroupReview } from "@/constants/gasTank";
import { BASE_USDC_ADDRESS } from "@walletchan/shared/contracts";
import type { PreviewEnvironment } from "./previewEnvironment";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";
import { createPreviewTxScenario, type PreviewWalletType } from "./fixtures";
import { previewAssets } from "./previewAssets";

type Stage = NonNullable<CompletedTransaction["gasTank"]>["stage"];
export const refillSteps: Stage[] = ["refilling", "broadcasting", "pending", "confirmed"];

export function gasTankActivity(wallet: PreviewWalletType, stage: Stage, createdAt: number, chainId = 8453): CompletedTransaction {
  const request = createPreviewTxScenario(wallet, "gas-tank");
  const confirmed = stage === "confirmed";
  const failed = stage === "failed";
  const stopped = failed || stage === "paused";
  return {
    id: "preview-gas-tank-swap", tx: { ...request.tx, chainId, gas: "138000", maxFeePerGas: "125000000" }, accountId: request.accountId,
    accountType: request.accountType, chainName: chainId === 8453 ? "Base" : "Arbitrum", chainId,
    origin: request.origin, favicon: previewAssets.dapps.uniswap, createdAt,
    status: confirmed ? "success" : stopped ? "failed" : stage === "pending" ? "pending" : "processing",
    completedAt: confirmed || stopped ? createdAt + 12000 : undefined,
    txHash: confirmed || stage === "pending" ? "0x" + "ad".repeat(32) : undefined,
    gasTank: {
      stage, expired: stage === "paused", refillUsd: "1.00", relayFeeUsd: confirmed ? "0.006444" : "0.027",
      baseGasUsd: confirmed && chainId === 8453 ? "0.006759" : undefined,
      sourceTxHash: "0x" + "ba".repeat(32),
      destinationTxHash: chainId !== 8453 && !failed && stage !== "refilling" && stage !== "delayed" ? "0x" + "ab".repeat(32) : undefined,
    },
    functionName: "swap",
    swapMeta: { sellTokenSymbol: "ETH", sellTokenLogo: previewAssets.chains.ethereum,
      buyTokenSymbol: "USDC", buyTokenLogo: previewAssets.tokens.usdc },
    gasData: confirmed ? { gasUsed: "115000", gasLimit: "138000", effectiveGasPrice: "125000000" } : undefined,
    assetChanges: confirmed ? {
      blockNumber: "31245001", nativeDelta: "-42000000000000000",
      erc20Transfers: [{ token: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", direction: "in",
        counterparty: request.tx.to!, amountWei: "148620000", symbol: "USDC", decimals: 6, logoUrl: previewAssets.tokens.usdc }],
    } : undefined,
  };
}

export function seedTankHistory(environment: PreviewEnvironment) {
  const { route, scenario, wallet } = environment.parsed.state;
  const started = Date.now() - 15000;
  if (route === "portfolio" && scenario.startsWith("tank-")) {
    const stage = [...refillSteps, "paused", "failed", "delayed", "locked"] as const;
    const match = stage.find(value => scenario === "tank-" + value);
    if (match) environment.txHistory.unshift(gasTankActivity(wallet, match, started));
    if (scenario === "tank-expired-swap" || scenario === "tank-expired-bridge") {
      const bridge = scenario === "tank-expired-bridge";
      const swap = gasTankActivity(wallet, "paused", started);
      environment.txHistory.unshift({
        ...swap, origin: bridge ? "Bridge ETH → Arbitrum" : "Swap ETH to USDC", favicon: undefined,
        ...(bridge && {bridge:{sourceChainId:8453,destinationChainId:42161,destinationChainName:"Arbitrum"}}),
        gasTank:{...swap.gasTank!,destinationTxHash:"0x"+"ba".repeat(32)},
        swapMeta:{...swap.swapMeta!,refillRetry:{sell:"native",sellDecimals:18,amount:"500000000000000000",
          buy:bridge ? "0xaf88d065e77c8cc2239327c5edb3a432268e5831" : "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",buyDecimals:6,slippageBps:50}},
        tx: { ...swap.tx, value: "500000000000000000" },
      });
    }
    if (scenario === "tank-arbitrum") environment.txHistory.unshift(gasTankActivity(wallet, "broadcasting", started, 42161));
  }
}

export function startTankRefill(environment: PreviewEnvironment, type: string, runtimeMessageListeners: Set<(...args: unknown[]) => void>) {
  const { route, scenario, wallet } = environment.parsed.state;
  if (type === "previewStartRefill" && route === "tx" && scenario.startsWith("gas-tank")) {
    const createdAt = Date.now();
    environment.txHistory.unshift(gasTankActivity(wallet, "refilling", createdAt));
    refillSteps.slice(1).forEach((stage, index) => {
      window.setTimeout(() => {
        const tx = gasTankActivity(wallet, stage, createdAt);
        environment.txHistory[0] = tx;
        for (const listener of runtimeMessageListeners) listener({ type: "txHistoryUpdated", txId: tx.id }, {}, () => {});
      }, (index + 1) * 4000);
    });
    return true;
  }
  return false;
}

function fundingKind(chain: number, token: string) {
  if (chain !== 8453) return "bridge";
  return token.toLowerCase() === BASE_USDC_ADDRESS.toLowerCase() ? "direct" : "swap";
}

const tanks = new WeakMap<PreviewEnvironment, { balance: bigint; rows: object[] }>();
export function previewWithdrawal(environment: PreviewEnvironment, message: Record<string, string>) {
  const tank = tanks.get(environment) ?? { balance: 24820000n, rows: [] as object[] };
  tanks.set(environment, tank);
  if (message.type === "quoteGasTankRefill") {
    const {group} = message as {group?:GroupReview};
    const calls = group?.kind === "swap" ? group.entries.map(e => e.tx) : group?.calls ?? [];
    return {success:true,quoteId:"preview",balance:"24.82",cost:"1.027",
      nativeBalance:String(groupValue(calls)),refillWei:"500000000000000",usd:"1.00",fee:"0.027",expiresAt:Date.now()+45000};
  }
  if (message.type === "getGasTankBalance") return { success: true, balance: String(tank.balance), minimum: "0.50" };
  if (message.action === "history") return { success: true, rows: tank.rows };
  if (message.type === "gasTankFunding") {
    const input = (message as unknown as { input: { chainId: number; token: string; amount: string } }).input;
    if (message.action === "quote") {
      const kind = fundingKind(input.chainId, input.token);
      const output = kind === "direct" ? input.amount :
        String(Math.round(Number(input.amount) / 1e18 * 1749.69 * (kind === "bridge" ? 0.996 : 0.999) * 1e6));
      return { success: true, id: crypto.randomUUID(), kind, output, minimum: String(BigInt(output) * 99n / 100n),
        expiresAt: Date.now() + 90000, estimatedTime: 6, entries: [{
          tx: { from: message.from, to: "0x5462000000000000000000000000000000009183", value: "0x0", data: "0x", chainId: input.chainId },
          origin: "Gas Tank", favicon: null, bridge: kind === "bridge" ? { routeName: "Across" } : undefined,
        }] };
    }
    const kind = fundingKind(Number(message.chainId), message.token);
    const row = { id: crypto.randomUUID(), status: "pending", kind, createdAt: Date.now(),
      recipient: message.from, amount: String(Number(message.output)/1e6) };
    tank.rows.unshift(row);
    const settle = () => {
      tank.balance += BigInt(message.output);
      row.status = "success";
    };
    if (kind === "direct") settle();
    else setTimeout(settle, 5000);
    return {success: true};
  }
  const fee = 10000n;
  const amount = message.amount === "max" ? tank.balance - fee : BigInt(message.amount);
  if (amount <= 0n || amount + fee > tank.balance) return { success: false };
  if (message.action === "quote") return {
    success: true, recipient: message.recipient, balance: String(tank.balance), amount: String(amount),
    fee: String(fee), approval: String(fee), quoteId: "preview", expiresAt: Date.now() + 45000, needsAuthorization: !tank.rows.length,
  };
  if (message.action !== "confirm") return { success: false };
  tank.balance -= amount + fee;
  tank.rows.unshift({ id: crypto.randomUUID(), status: "success", amount: String(Number(amount) / 1e6),
    recipient: message.recipient, fee: String(fee), txHash: "0x" + "ef".repeat(32) });
  return { success: true };
}
