import { sendAccountMessage } from "../../lib/privateAccountMessage";
import type { HardwareWalletAccountSelection } from "@/components/HardwareWallet/types";
import type { SeedGroup, SafeBunkerAccount } from "@/chrome/types";
import type { RestoredBunkerSelection } from "./useBunkerOnboardingSelection";
import type { LedgerAccountSelection } from "@/components/Ledger/AddLedgerFlow";
import type { TrezorAccountSelection } from "@/components/Trezor/AddTrezorFlow";
import { validateAndDeriveAddress } from "@/utils/privateKeyUtils";
import { ONBOARDING_OWNER_SESSION_KEY } from "./onboardingEnvironment";
import { CHAIN_REGISTRY } from "@/constants/chainRegistry";
import { refreshOnboardingSafe, type SafeOnboardingSelection } from "./safeOnboarding";
import type { AccountTypeChoice } from "./onboardingTypes";

interface OnboardingSubmissionInput {
  createNewWallet?: boolean;
  initializationOwnerId: string;
  accountType: AccountTypeChoice;
  password: string;
  apiKey: string;
  walletAddress: string;
  bankrDisplayName: string;
  privateKey: string;
  privateKeyDisplayName: string;
  viewOnlyAddress: string;
  viewOnlyDisplayName: string;
  mnemonic: string;
  seedIndices: number[];
  seedGroupName: string;
  seedAccountDisplayName: string;
  shellSelection?: import("@/components/KeycardShell/Setup").ShellSelection | null;
  ledgerSelection: LedgerAccountSelection | null;
  trezorSelection: TrezorAccountSelection | null;
  gridPlusSelection?: HardwareWalletAccountSelection | null;
  safeSelection?: SafeOnboardingSelection | null;
  walletSelection?: import("@/components/AddAccount/WalletConnectSetup").WalletConnectSelection | null;
  importBunkers?: (group: SeedGroup) => Promise<RestoredBunkerSelection>;
  resolveAddress(input: string): Promise<string | null>;
}

async function requireSuccess<T extends { success?: boolean; error?: string }>(
  message: Record<string, unknown>,
  fallback: string,
): Promise<T> {
  const response = await sendAccountMessage<T>(message);
  if (!response?.success) throw new Error(response?.error || fallback);
  return response;
}

export async function submitOnboardingAccount(
  input: OnboardingSubmissionInput,
): Promise<void> {
  let initializationId: string | null = null;
  try {
    let finalChainName = "Base";
    let finalAddress: string;
    let finalDisplayAddress: string;
    let resolvedBankrAddress: string | null = null;
    let resolvedViewOnlyAddress: string | null = null;

    if (input.accountType === "privateKey") {
      const result = validateAndDeriveAddress(input.privateKey);
      if (!result.valid || !result.address || !result.normalizedKey) {
        throw new Error(result.error || "Invalid private key");
      }
    } else if (input.accountType === "seedPhrase") {
      if (!input.createNewWallet && !input.mnemonic.trim()) throw new Error("Seed phrase is required");
    } else if (input.accountType === "safeBunker") {
      if (!input.mnemonic.trim() || !input.importBunkers) throw new Error("Import the Bunker seed phrase first");
    } else if (input.accountType === "bankr") {
      resolvedBankrAddress = await input.resolveAddress(
        input.walletAddress.trim(),
      );
      if (!resolvedBankrAddress) throw new Error("Invalid address or name");
    } else if (input.accountType === "viewOnly") {
      resolvedViewOnlyAddress = await input.resolveAddress(
        input.viewOnlyAddress.trim(),
      );
      if (!resolvedViewOnlyAddress) throw new Error("Invalid address or name");
    } else if (input.accountType === "safe") {
      if (!input.safeSelection?.snapshots.length) throw new Error("Go back and verify your Safe first");
    } else if ((input.accountType === "ledger" && !input.ledgerSelection) || (input.accountType === "keycardShell" && !input.shellSelection)) {
      throw new Error("Connect your device and select at least one account");
    } else if (input.accountType === "trezor" && !input.trezorSelection) {
      throw new Error("Connect your Trezor and select at least one account");
    }

    if (input.accountType === "walletConnect") {
      if (!input.walletSelection?.addresses.length) throw new Error("Connect your wallet first");
      initializationId = input.initializationOwnerId;
    } else if (input.accountType !== "gridplus") {
      const initialization = await requireSuccess<{
        success: boolean;
        initializationId?: string;
        error?: string;
      }>(
        {
          type: "beginOnboardingInitialization",
          initializationId: input.initializationOwnerId,
        },
        "Failed to start wallet setup safely",
      );
      if (!initialization.initializationId) {
        throw new Error("Failed to start wallet setup safely");
      }
      initializationId = initialization.initializationId;

    }

    const initializeCredential = async (credential: string) => {
      const unlocked = await requireSuccess<{
        success: boolean;
        passwordType?: string;
        error?: string;
      }>(
        {
          type: "initializeOnboardingCredential",
          initializationId,
          credential,
          password: input.password,
        },
        "Failed to verify the wallet password",
      );
      if (unlocked.passwordType !== "master") {
        throw new Error("Failed to verify the wallet password");
      }
    };

    if (input.accountType === "gridplus") {
      if (!input.gridPlusSelection) throw new Error("Connect your GridPlus and select accounts first.");
      // The background consumes the memory-only pairing ticket, initializes the
      // vault and commits verified accounts. No pairing secret enters this page.
      const response = await requireSuccess<{ success: boolean; account: { address: string; displayName?: string } }>({
        type: "gridPlusCompleteOnboarding", ...input.gridPlusSelection,
        initializationId: input.initializationOwnerId, password: input.password,
      }, "Connect your Gridplus again to finish setup.");
      finalAddress = response.account.address;
      finalDisplayAddress = response.account.displayName || finalAddress;
    } else if (input.accountType === "seedPhrase") {
      await initializeCredential("pk-only-mode");
      const response = await requireSuccess<{
        success: boolean;
        error?: string;
        account?: { address?: string; displayName?: string };
      }>(
        {
          type: input.createNewWallet ? "createOnboardingSeedAccount" : "addSeedPhraseGroup",
          ...(input.createNewWallet ? { initializationId } : {
          mnemonic: input.mnemonic,
          indices: input.seedIndices,
          name: input.seedGroupName || undefined,
          accountDisplayName: input.seedAccountDisplayName || undefined,
          }),
        },
        "Failed to create seed phrase account",
      );
      if (!response.account?.address) {
        throw new Error("Seed phrase account was not committed safely");
      }
      finalAddress = response.account.address;
      finalDisplayAddress = response.account.displayName || finalAddress;
    } else if (input.accountType === "walletConnect") {
      await initializeCredential("pk-only-mode");
      const { id, addresses } = input.walletSelection!;
      const { account } = await requireSuccess<{ success: boolean; account?: { type: string; id: string; address: string; displayName?: string } }>({
        type: "walletConnectAccount", action: "save", initializationId, id, addresses,
      }, "Reconnect your wallet to finish setup");
      if (account?.type !== "walletConnect" || !account.id || account.address !== addresses[0]) {
        throw new Error("WalletConnect account was not saved");
      }
      const accountId = account.id;
      await requireSuccess({ type: "setActiveAccount", accountId }, "Could not select the connected account");
      finalAddress = account.address;
      finalDisplayAddress = account.displayName || finalAddress;
    } else if (input.accountType === "safeBunker") {
      await initializeCredential("pk-only-mode");
      const saved = await requireSuccess<{ success: boolean; group: SeedGroup }>({ type: "saveSeedPhraseOnly", generate: false, mnemonic: input.mnemonic }, "Could not save the Bunker phrase");
      if (typeof saved.group?.id !== "string" || !saved.group.id) throw new Error("Bunker phrase was not saved safely");
      const selected = await input.importBunkers!(saved.group);
      const accounts = await chrome.runtime.sendMessage({ type: "getAccounts" }) as SafeBunkerAccount[];
      const account = Array.isArray(accounts) ? accounts.find(a => a.id === selected.accountId && a.type === "safeBunker" && a.seedGroupId === saved.group.id && a.chainId === selected.chainId) : undefined;
      if (!account) throw new Error("Bunker account was not committed safely");
      await requireSuccess({ type: "setActiveAccount", accountId: account.id }, "Could not select the imported Bunker");
      finalAddress = account.address; finalDisplayAddress = account.displayName || account.address;
      finalChainName = CHAIN_REGISTRY.find(chain => chain.chainId === account.chainId)?.name || "Base";
    } else if (input.accountType === "privateKey") {
      const result = validateAndDeriveAddress(input.privateKey);
      if (!result.valid || !result.address || !result.normalizedKey) {
        throw new Error(result.error || "Invalid private key");
      }
      await initializeCredential("pk-only-mode");
      await requireSuccess(
        {
          type: "addPrivateKeyAccount",
          privateKey: result.normalizedKey,
          displayName: input.privateKeyDisplayName.trim() || undefined,
        },
        "Failed to add private key account",
      );
      finalAddress = result.address;
      finalDisplayAddress = input.privateKeyDisplayName.trim() || result.address;
    } else if (input.accountType === "viewOnly") {
      const resolvedAddress = resolvedViewOnlyAddress!;
      const displayName =
        input.viewOnlyDisplayName.trim() ||
        (input.viewOnlyAddress.trim() !== resolvedAddress
          ? input.viewOnlyAddress.trim()
          : undefined);
      await initializeCredential("pk-only-mode");
      await requireSuccess(
        { type: "addImpersonatorAccount", address: resolvedAddress, displayName },
        "Failed to add view-only account",
      );
      finalAddress = resolvedAddress;
      finalDisplayAddress = displayName || resolvedAddress;
    } else if (input.accountType === "bankr") {
      const resolvedAddress = resolvedBankrAddress!;
      const displayName =
        input.bankrDisplayName.trim() ||
        (input.walletAddress.trim() !== resolvedAddress
          ? input.walletAddress.trim()
          : undefined);
      await initializeCredential(input.apiKey.trim());
      await requireSuccess(
        { type: "addBankrAccount", address: resolvedAddress, displayName },
        "Failed to add Bankr account",
      );
      finalAddress = resolvedAddress;
      finalDisplayAddress = input.bankrDisplayName.trim() || input.walletAddress.trim();
    } else if (input.accountType === "safe") {
      await initializeCredential("pk-only-mode");
      const verified = await refreshOnboardingSafe(input.safeSelection!);
      const response = await requireSuccess<{ success: boolean; account?: { address?: string; displayName?: string }; error?: string }>(
        { type: "importSafeAccount", address: verified.address, chainIds: verified.snapshots.map((snapshot) => snapshot.chainId), verificationIds: verified.verificationIds, importedBy: "manual" },
        "Failed to import Safe",
      );
      if (!response.account?.address) throw new Error("Safe account was not committed safely");
      finalAddress = response.account.address;
      finalDisplayAddress = response.account.displayName || finalAddress;
      const network = CHAIN_REGISTRY.find((chain) => verified.snapshots.some((snapshot) => snapshot.chainId === chain.chainId));
      finalChainName = network?.name || "Base";
    } else if (input.accountType === "ledger" || input.accountType === "keycardShell") {
      await initializeCredential("pk-only-mode");
      const response = await requireSuccess<{
        success: boolean;
        error?: string;
        account?: { address?: string; displayName?: string };
      }>(
        input.accountType === "keycardShell"
          ? { type: "addKeycardShellAccounts", ...input.shellSelection! }
          : { type: "addLedgerAccounts", ...input.ledgerSelection! },
        "Failed to add hardware account",
      );
      if (!response.account?.address) {
        throw new Error("Hardware account was not committed safely");
      }
      finalAddress = response.account.address;
      finalDisplayAddress = response.account.displayName || finalAddress;
    } else {
      await initializeCredential("pk-only-mode");
      const response = await requireSuccess<{
        success: boolean;
        error?: string;
        account?: { address?: string; displayName?: string };
      }>(
        { type: "addTrezorAccounts", ...input.trezorSelection! },
        "Failed to add Trezor account",
      );
      if (!response.account?.address) {
        throw new Error("Trezor account was not committed safely");
      }
      finalAddress = response.account.address;
      finalDisplayAddress = response.account.displayName || finalAddress;
    }

    await chrome.storage.sync.set({
      address: finalAddress,
      displayAddress: finalDisplayAddress,
      chainName: finalChainName,
    });
    if (input.accountType !== "gridplus") await requireSuccess(
      { type: "completeOnboardingInitialization", initializationId },
      "Wallet setup did not complete safely",
    );
    initializationId = null;
    try {
      sessionStorage.removeItem(ONBOARDING_OWNER_SESSION_KEY);
    } catch {
      // Non-secret session metadata is best effort only.
    }

    const { isArcBrowser: storedIsArc } = await chrome.storage.sync.get([
      "isArcBrowser",
    ]);
    if (!storedIsArc) {
      try {
        await chrome.runtime.sendMessage({
          type: "setSidePanelMode",
          enabled: true,
        });
      } catch {
        // Popup mode remains available as a fallback.
      }
    }
    void chrome.runtime.sendMessage({ type: "onboardingComplete" });
  } catch (error) {
    if (initializationId) {
      await chrome.runtime
        .sendMessage({
          type: "rollbackOnboardingInitialization",
          initializationId,
        })
        .catch(() => undefined);
    }
    throw error;
  }
}
