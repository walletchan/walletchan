// Mounted only by the offline review bundle. Use the real UI and fee model.
import React from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "/src/theme";
import { NetworksProvider } from "/src/contexts/NetworksContext";
import { quoteRescueGas } from "/src/chrome/rescue/guidedGas";
import { previewPortfolioResponse } from "/src/preview/portfolioScenarioFixtures";
import { SponsoredConfirmationScreen } from "/src/components/Rescue/SponsoredCalls";
import { Results } from "/src/components/Rescue/Result";
import RescueFunds from "/src/components/Rescue/RescueFunds";
import "/src/index.css";

const source = { id: "old", type: "privateKey", displayName: "Old wallet", address: "0x" + "1".repeat(40) };
const payer = { id: "gas", type: "privateKey", displayName: "Gas wallet", address: "0x" + "2".repeat(40) };
let receiptChecks = 0;
const reviewed = new Set();
const send = chrome.runtime.sendMessage;
chrome.runtime.sendMessage = async (message, ...args) => {
  switch (message.type) {
    case "getAccounts": {
      const accounts = [source, payer];
      args[0]?.(accounts);
      return accounts;
    }
    case "setCompromised": return { success: true };
    case "reviewRescue": {
      const { selection } = message;
      const { chainId, relay, assets } = selection;
      const funded = reviewed.has(chainId);
      reviewed.add(chainId);
      return { success: true, result: {
        ...selection, id: crypto.randomUUID(), source: source.address, payer: payer.address,
        expires: Date.now() / 1000 + 120,
        assets: assets.map(asset => ({ ...asset, amount: "2812260000000000000" })),
        ...quoteRescueGas(chainId, relay, assets, 100000000n, 1000000n, funded ? 10n ** 18n : 0n),
      } };
    }
    case "rescueStatus": return { success: true, result: {
      status: ++receiptChecks === 1 ? "Inclusion unverified · checking again…" : "Assets received",
    } };
    case "confirmRescue": throw Error("Unexpected submission");
    default: return send(message, ...args);
  }
};

const fetchPreview = window.fetch;
window.fetch = (url, init) => {
  if (String(url).includes("/portfolio/nfts?")) return Promise.resolve(Response.json({
    address: source.address, source: "alchemy", items: [{
      chainId: 1, standard: "erc1155", tokenAddress: "0x" + "7".repeat(40), balance: "2",
      tokenId: String(2n ** 256n - 1n), collectionName: "Founding member edition",
    }],
  }));
  if (String(url).includes("/portfolio?")) {
    const { tokens } = previewPortfolioResponse;
    const eth = tokens.find(t => t.symbol === "ETH");
    return Promise.resolve(Response.json({
      tokens: [...tokens, { ...eth, chainId: 1 }], totalValueUsd: previewPortfolioResponse.totalValueUsd + eth.valueUsd,
      defiPositions: [{
        protocol: "Merkl", chainId: 1, type: "rewards", name: "Merkl Rewards", valueUsd: 0,
        siteUrl: "https://merkl.example/", assets: [],
        rewardAssets: [{ ...eth, chainId: 1, symbol: "Avon Points", valueUsd: 0, priceUsd: 0, logoUrl: undefined }],
      }],
    }));
  }
  return fetchPreview(url, init);
};

document.body.classList.add("fullscreen-mode");
const root = document.getElementById("preview-root");
root.style.height = "100%";
const preview = createRoot(root);
function mount(screen) {
  preview.render(
    <ThemeProvider fixedThemeId={new URLSearchParams(location.search).get("theme")}>
      <NetworksProvider>{screen}</NetworksProvider>
    </ThemeProvider>,
  );
}
mount(<RescueFunds accounts={[source, payer]} />);
window.showCompromisedAccounts = () => mount(
  <RescueFunds
    accounts={[{ ...source, compromised: true }, { ...payer, compromised: true }]}
    activeAccountId={payer.id}
  />
);
window.showUnsupportedRequest = () => mount(
  <SponsoredConfirmationScreen
    sponsorship={{ source: { ...source, compromised: true }, chainId: 324, target: { kind: "transaction", id: "test" } }}
    title="Transaction request" outcome={<div>Original request</div>}
    rejectAction={<button onClick={() => mount("Request rejected")}>Reject</button>}
  />
);
window.showPendingReceipt = () => mount(
  <Results sourceId={source.id} results={[{ chainId: 1, accepted: true, record: {
    chainId: 1, payer: payer.address, recipient: payer.address, assets: [], relay: "flashbots",
    maxBlock: "12345678", hash: "0x" + "a".repeat(64),
  } }]} />
);
