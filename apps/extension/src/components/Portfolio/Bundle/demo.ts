import { BASE_CHAIN_ID, WCHAN_TOKEN_ADDRESS } from "@walletchan/shared/contracts";
import type { DefiPosition, PortfolioResponse, PortfolioToken } from "@/chrome/portfolio/api";
import { CANONICAL_USDC_BY_CHAIN_ID } from "@/constants/canonicalTokens";
import { aggregateBundle } from "./model";

const icons = {
  ETH: "/chainIcons/ethereum.svg",
  USDC: "/preview-assets/usdc.svg",
  WCHAN: "/walletchan-icon.png",
  AAVE: "/preview-assets/aave-token.svg",
  ARB: "/chainIcons/arbitrum.svg",
  OP: "/chainIcons/optimism.svg",
};
type DemoSymbol = keyof typeof icons;
const prices = { ETH: 3200, USDC: 1, WCHAN: 0.0001, AAVE: 160, ARB: 0.8, OP: 2 };

function token(symbol: DemoSymbol, amount: number, chainId = 1): PortfolioToken {
  return {
    symbol, name: symbol === "WCHAN" ? "WalletChan" : symbol, chainId, logoUrl: icons[symbol],
    contractAddress: symbol === "ETH" ? "native"
      : symbol === "WCHAN" ? WCHAN_TOKEN_ADDRESS
      : symbol === "USDC" ? CANONICAL_USDC_BY_CHAIN_ID.get(chainId)!
      : "0x" + String(Object.keys(icons).indexOf(symbol)).repeat(40),
    decimals: symbol === "USDC" ? 6 : 18,
    balance: String(amount), balanceFormatted: String(amount),
    priceUsd: prices[symbol], valueUsd: prices[symbol] * amount,
  };
}

function holdings(tokens: PortfolioToken[], defiPositions: DefiPosition[] = []): PortfolioResponse {
  return {
    tokens, defiPositions,
    totalValueUsd: [...tokens, ...defiPositions].reduce((sum, item) => sum + item.valueUsd, 0),
  };
}

export function createDemoBundle(now = Date.now()) {
  const main = "0x12af00000000000000000000000000000000d839";
  const trading = "0x73bd00000000000000000000000000000000ac25";
  const savings = "0x8ec40000000000000000000000000000000017bb";
  const names = new Map([[main, "Main wallet"], [trading, "Trading"], [savings, "Savings"]]);
  const data = new Map([
    [main, holdings([token("ETH", 1.75), token("USDC", 2400), token("AAVE", 8)], [
      {
        protocol: "Aave V3", protocolLogo: icons.AAVE, chainId: 1, type: "lending", name: "Lending",
        assets: [token("ETH", 1)], borrowAssets: [token("USDC", 800)], rewardAssets: [], valueUsd: 2400,
      },
    ])],
    [trading, holdings([token("ETH", 0.5), token("ARB", 1250, 42161), token("USDC", 1200, 42161)], [
      {
        protocol: "Uniswap V3", protocolLogo: "/preview-assets/uniswap.svg", chainId: BASE_CHAIN_ID, type: "liquidity", name: "ETH / WCHAN",
        assets: [token("ETH", 0.25, BASE_CHAIN_ID), token("WCHAN", 8_000_000, BASE_CHAIN_ID)],
        rewardAssets: [token("WCHAN", 160_000, BASE_CHAIN_ID)],
        valueUsd: 1616,
      },
    ])],
    [savings, holdings([token("USDC", 750), token("WCHAN", 14_000_000, BASE_CHAIN_ID), token("OP", 350, 10)])],
  ]);
  const model = aggregateBundle(data);
  const values = [
    16740, 17180, 16950, 17400, 17510, 17240, 17100, 16680, 16900, 16820,
    17460, 17530, 18240, 18150, 18420, 17840, 17710, 18280, 18090, 18560,
    19350, 19470, 19160, 19380, 18840, 19030, 19650, 20120, model.total,
  ];
  const history = values.map((totalValueUsd, index) => ({
    timestamp: now - (values.length - 1 - index) * 6 * 3_600_000,
    totalValueUsd,
  }));
  return { names, model, bundle: { id: "demo", name: "Demo bundle", addresses: [...data.keys()], history } };
}
