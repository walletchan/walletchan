// Resolve the registry at generation time. Only public fields reach the site.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { tsImport } from "tsx/esm/api";

const { MAINNET_CHAIN_REGISTRY } = await tsImport(
  "../../extension/src/constants/chainRegistry.ts",
  import.meta.url,
);
const destination = fileURLToPath(
  new URL("../app/bunker-mode/chains.json", import.meta.url),
);
const chains = MAINNET_CHAIN_REGISTRY.map(({ chainId, name, icon, rpcUrl, explorer }) => ({
  id: chainId,
  name,
  icon,
  rpcUrls: [rpcUrl],
  explorer,
}));
if (!chains?.length) throw new Error("No mainnets found");
const output = JSON.stringify(chains, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (fs.readFileSync(destination, "utf8") !== output)
    throw new Error(
      "Bunker chains are stale. Run node scripts/sync-bunker-chains.mjs",
    );
} else fs.writeFileSync(destination, output);
// Keep the website assets aligned with the registry's approved chain artwork.
for (const chain of chains) {
  const sourceIcon = fileURLToPath(
    new URL(`../../extension/public${chain.icon}`, import.meta.url),
  );
  const targetIcon = fileURLToPath(
    new URL(`../public${chain.icon}`, import.meta.url),
  );
  if (process.argv.includes("--check")) {
    if (
      !fs.existsSync(targetIcon) ||
      !fs.readFileSync(sourceIcon).equals(fs.readFileSync(targetIcon))
    )
      throw new Error(`Bunker icon is stale: ${chain.name}`);
  } else {
    fs.mkdirSync(
      fileURLToPath(new URL("../public/chainIcons", import.meta.url)),
      { recursive: true },
    );
    fs.copyFileSync(sourceIcon, targetIcon);
  }
}
console.log(
  `${chains.length} WalletChan mainnets ${process.argv.includes("--check") ? "verified" : "exported"}`,
);
