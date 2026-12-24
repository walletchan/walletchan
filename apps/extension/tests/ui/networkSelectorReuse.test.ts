import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path: string) =>
  readFile(new URL(`../../src/${path}`, import.meta.url), "utf8");

test("network pickers reuse the shared selector or its ordering model", async () => {
  const [shared, swap, send, tokenSelector, homepage, dappDock, accountControls] = await Promise.all([
    readSource("components/shared/NetworkSelector/NetworkSelectorScreen.tsx"),
    readSource("components/Swap/BridgeChainTokenPickerScreen.tsx"),
    readSource("components/Transfer/NetworkPicker.tsx"),
    readSource("components/Swap/TokenSelector.tsx"),
    readSource("components/PortfolioTabs.tsx"),
    readSource("components/HomeDappDock.tsx"),
    readSource("components/AccountNetworkControls.tsx"),
  ]);

  assert.match(shared, /label="Search networks"/u);
  assert.match(shared, /sortNetworkSelectorOptions\(networks, pinnedIds\)/u);
  assert.match(shared, /!isTransfer && isSelected &&/u);
  assert.match(shared, /aria-pressed=\{isSelected\}/u);
  assert.match(shared, /!isTransfer && network\.nativeSymbol/u);
  assert.match(shared, /network\.nativeSymbol\?\.toLowerCase\(\)\.includes\(normalizedSearch\)/u);
  assert.match(shared, /isDisabled=\{!isSelectable\}/u);
  assert.match(shared, /Safe not deployed/u);
  for (const picker of [swap, send, tokenSelector, await readSource("components/MultiToken/AssetPicker.tsx")]) {
    assert.match(picker, /<NetworkSelectorScreen\s+variant="transfer"/u);
  }
  const filters = await readSource("components/Portfolio/PortfolioFilters.tsx");
  const bundle = await readSource("components/Portfolio/Bundle/BundleOverview.tsx");
  assert.match(homepage, /<PortfolioFilters/u);
  assert.match(bundle, /<PortfolioFilters/u);
  assert.doesNotMatch(filters, /variant="transfer"/u);
  assert.match(filters, /<NetworkSelectorScreen/u);
  assert.match(filters, /includeAllNetworks/u);
  assert.match(dappDock, /sortNetworkSelectorOptions\(chains\)/u);
  assert.match(dappDock, /isDisabled=\{!isSelectable\}/u);
  assert.match(dappDock, /Safe not deployed/u);
  assert.match(accountControls, /sortNetworkSelectorOptions/u);
  assert.match(accountControls, /isDisabled=\{!chain\.isSelectable\}/u);
  assert.match(accountControls, /Safe not deployed/u);
  assert.match(accountControls, /size="32px"\s+withChip/u);
});

test("Send and Swap token pickers share the compact nested network trigger", async () => {
  const [trigger, picker, sendPicker, swapPicker, swapModal] = await Promise.all([
    readSource("components/shared/TokenPickerNetworkButton.tsx"),
    readSource("components/Swap/TokenPickerContent.tsx"),
    readSource("components/Swap/TokenSelector.tsx"),
    readSource("components/Swap/BridgeChainTokenPickerScreen.tsx"),
    readSource("components/Swap/BridgeChainTokenModal.tsx"),
  ]);

  assert.match(trigger, /Change network, currently \$\{chainName\}/u);
  assert.match(trigger, /!inHeader && \(/u);
  assert.match(trigger, /ChevronDownIcon/u);
  assert.match(trigger, /inHeader \? "34px" : "24px"/u);
  assert.match(trigger, /borderColor="border\.default"/u);
  assert.match(sendPicker, /<TokenPickerContent/u);
  assert.match(swapPicker, /<TokenPickerContent/u);
  assert.match(picker, /trailing=\{onOpenNetworkPicker[\s\S]*?<TokenPickerNetworkButton inHeader/u);
  assert.match(swapModal, /setPanel\("chains"\)/u);
  assert.match(swapModal, /setPanel\("tokens"\)[\s\S]*?onSelectChain\(chainId\)/u);
});
