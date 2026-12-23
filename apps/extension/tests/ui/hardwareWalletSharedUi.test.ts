import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GRIDPLUS_DERIVATION_OPTIONS } from "../../src/components/GridPlus/gridPlusDerivation";
import { shellBrand } from "../../src/components/KeycardShell/brand";
import { LEDGER_DERIVATION_OPTIONS } from "../../src/components/Ledger/ledgerDerivation";
import { TREZOR_DERIVATION_OPTIONS } from "../../src/components/Trezor/trezorDerivation";

const readSource = (path: string) =>
  readFile(new URL(`../../src/components/${path}`, import.meta.url), "utf8");

test("Keycard Shell uses a square symbol in hardware avatar slots", async () => {
  const asset = new URL(`../../public${shellBrand.logoAssets.lettermark}`, import.meta.url);
  const svg = await readFile(asset, "utf8");
  const viewBox = svg.match(/viewBox="([^"]+)"/);
  assert.ok(viewBox);
  const [, , width, height] = viewBox[1].split(/\s+/).map(Number);
  assert.ok(width > 0 && width === height);
  assert.equal(shellBrand.logoAspectRatios.lettermark, 1);
});

test("shared hardware presentation remains provider-configured and effect-free", async () => {
  const sources = await Promise.all(
    [
      "HardwareWallet/HardwareWalletLogo.tsx",
      "HardwareWallet/HardwareWalletAvatar.tsx",
      "HardwareWallet/HardwareWalletDevicePanel.tsx",
      "HardwareWallet/HardwareWalletDerivationPicker.tsx",
      "HardwareWallet/HardwareWalletSigningStatus.tsx",
      "HardwareWallet/HardwareWalletSetupShell.tsx",
    ].map(readSource),
  );

  for (const source of sources) {
    assert.doesNotMatch(source, /\b(?:chrome\.|navigator\.|fetch\s*\()/);
    assert.doesNotMatch(source, /\b(?:Ledger|Trezor)\b/);
  }
});

test("the shared add-account controller owns provider-independent flow state", async () => {
  const source = await readSource(
    "HardwareWallet/AddHardwareWalletFlow.tsx",
  );

  assert.doesNotMatch(source, /\b(?:Ledger|Trezor|navigator\.hid)\b/);
  assert.match(source, /provider\.operations\.connect\(opId\)/);
  assert.match(source, /provider\.operations\.scan\(\{/);
  assert.match(source, /provider\.operations\.commitAccounts\(selection\)/);
  assert.match(source, /const opId = crypto\.randomUUID\(\)/);
  assert.match(source, /subscribeStatus\(\s*opId/);
  assert.match(source, /provider\.operations\.cancel\?\.\(opId\)/);
  assert.match(source, /account\.type !== "impersonator"/);
  assert.match(source, /count: 5/);
  assert.match(source, /Load 5 more/);
});

test("Ledger presentation delegates to the shared hardware components", async () => {
  const adapters = {
    "LedgerLogo.tsx": "HardwareWalletLogo",
    "LedgerAvatar.tsx": "HardwareWalletAvatar",
    "LedgerDevicePanel.tsx": "HardwareWalletDevicePanel",
    "LedgerDerivationPicker.tsx": "HardwareWalletDerivationPicker",
    "LedgerSigningStatus.tsx": "HardwareWalletSigningStatus",
    "LedgerSetupScreen.tsx": "HardwareWalletSetupShell",
  };

  for (const [file, sharedComponent] of Object.entries(adapters)) {
    const source = await readSource(`Ledger/${file}`);
    assert.match(source, new RegExp(`import \\{ ${sharedComponent} \\}`));
    assert.match(source, new RegExp(`<${sharedComponent}`));
  }
});

test("hardware pickers share labels while preserving provider paths, IDs and order", () => {
  const standard = [
    { value: "standard", label: "Standard (BIP-44)", path: "m/44'/60'/0'/0/{index}" },
    { value: "account", label: "Ledger Live", path: "m/44'/60'/{index}'/0/0" },
    { value: "legacy", label: "Legacy MEW", path: "m/44'/60'/0'/{index}" },
  ];
  assert.deepEqual(GRIDPLUS_DERIVATION_OPTIONS, standard);
  assert.deepEqual(TREZOR_DERIVATION_OPTIONS, standard);
  assert.deepEqual(LEDGER_DERIVATION_OPTIONS, [
    { value: "ledgerLive", label: "Ledger Live", path: "m/44'/60'/n'/0/0" },
    { value: "bip44", label: "Standard (BIP-44)", path: "m/44'/60'/0'/0/n" },
    { value: "legacyMew", label: "Legacy MEW", path: "m/44'/60'/0'/n" },
  ]);
});

test("Ledger device and signing copy remain provider-owned", async () => {
  const [devicePanel, signingStatus] = await Promise.all([
    readSource("Ledger/LedgerDevicePanel.tsx"),
    readSource("Ledger/LedgerSigningStatus.tsx"),
  ]);

  assert.match(devicePanel, /The Ethereum app is ready\./);
  assert.match(devicePanel, /Chrome will ask for USB access\./);
  assert.match(signingStatus, /Sign the request in your Ledger/);
});

test("Ledger keeps WebHID and trusted messages inside its provider adapter", async () => {
  const [flow, adapter] = await Promise.all([
    readSource("Ledger/AddLedgerFlow.tsx"),
    readSource("Ledger/ledgerFlowAdapter.ts"),
  ]);

  assert.match(flow, /<AddHardwareWalletFlow/);
  assert.doesNotMatch(flow, /\b(?:chrome\.|navigator\.)/);
  assert.match(adapter, /navigator as Navigator/);
  assert.match(adapter, /vendorId: 0x2c97/);
  assert.match(adapter, /type: "ledgerConnect"/);
  assert.match(adapter, /type: "ledgerScan"/);
  assert.match(adapter, /type: "addLedgerAccounts"/);
  assert.match(adapter, /type: "ledgerCancel"/);
  assert.match(adapter, /type === "offscreenLedgerStatus"/);
});

test("Trezor presentation and setup delegate to the shared hardware components", async () => {
  const adapters = {
    "TrezorLogo.tsx": "HardwareWalletLogo",
    "TrezorAvatar.tsx": "HardwareWalletAvatar",
    "TrezorSigningStatus.tsx": "HardwareWalletSigningStatus",
    "TrezorSetupScreen.tsx": "HardwareWalletSetupShell",
  };
  for (const [file, sharedComponent] of Object.entries(adapters)) {
    const source = await readSource(`Trezor/${file}`);
    assert.match(source, new RegExp(`import \\{ ${sharedComponent} \\}`));
    assert.match(source, new RegExp(`<${sharedComponent}`));
  }

  const [flow, adapter] = await Promise.all([
    readSource("Trezor/AddTrezorFlow.tsx"),
    readSource("Trezor/trezorFlowAdapter.ts"),
  ]);
  assert.match(flow, /<AddHardwareWalletFlow/);
  assert.doesNotMatch(flow, /@trezor\/connect/);
  assert.match(adapter, /type: "trezorConnect"/);
  assert.match(adapter, /type: "trezorScan"/);
  assert.match(adapter, /type: "addTrezorAccounts"/);
  assert.match(adapter, /type: "trezorCancel"/);
  assert.match(adapter, /type === "trezorStatus"/);
  assert.doesNotMatch(adapter, /Ethereum app/);
});
