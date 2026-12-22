import assert from "node:assert/strict";
import test from "node:test";

import {
  getChainEntriesForTab,
  getChainVisibilityCounts,
} from "../../src/components/Settings/chainsModel";

const networksInfo = {
  Ethereum: { chainId: 1, rpcUrl: "https://eth.drpc.org" },
  "Base Sepolia": {
    chainId: 84532,
    rpcUrl: "https://base-sepolia.drpc.org",
    hidden: true,
  },
  Local: {
    chainId: 31337,
    rpcUrl: "http://localhost:8545",
    isCustom: true,
  },
};

test("chain list tabs separate visible and hidden networks", () => {
  assert.deepEqual(getChainVisibilityCounts(networksInfo), { active: 2, hidden: 1 });
  assert.deepEqual(
    getChainEntriesForTab({
      networksInfo,
      visibilityTab: "active",
      search: "",
    }).map(([name]) => name),
    ["Ethereum", "Local"],
  );
  assert.deepEqual(
    getChainEntriesForTab({
      networksInfo,
      visibilityTab: "hidden",
      search: "",
    }).map(([name]) => name),
    ["Base Sepolia"],
  );
});

for (const visibilityTab of ["active", "hidden"] as const) {
  test(`${visibilityTab} chains put Ethereum first and mix custom and built-in chains alphabetically`, () => {
    const hidden = visibilityTab === "hidden";
    const entries = getChainEntriesForTab({
      networksInfo: {
        "Ethereum Sepolia": { chainId: 11155111, rpcUrl: "https://sepolia.example", hidden },
        Base: { chainId: 8453, rpcUrl: "https://base.example", hidden },
        Alpha: { ...networksInfo.Local, hidden },
        Ethereum: { ...networksInfo.Ethereum, hidden },
      },
      visibilityTab,
      search: "",
    });
    assert.deepEqual(entries.map(([name]) => name), ["Ethereum", "Alpha", "Base", "Ethereum Sepolia"]);
  });
}

test("chain search stays scoped to the selected visibility tab", () => {
  assert.deepEqual(
    getChainEntriesForTab({
      networksInfo,
      visibilityTab: "hidden",
      search: "84532",
    }).map(([name]) => name),
    ["Base Sepolia"],
  );
  assert.deepEqual(
    getChainEntriesForTab({
      networksInfo,
      visibilityTab: "active",
      search: "base-sepolia.drpc.org",
    }),
    [],
  );
});
