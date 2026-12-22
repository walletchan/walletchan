import { sendAccountMessage } from "../../lib/privateAccountMessage";
import type { HardwareWalletDevice, HardwareWalletFlowProvider } from "@/components/HardwareWallet/types";
import type { GridPlusDerivationScheme } from "@/chrome/gridplus/derivation";
import { GRIDPLUS_HARDWARE_WALLET_BRAND } from "./gridPlusBrand";
import { GRIDPLUS_DERIVATION_OPTIONS } from "./gridPlusDerivation";

export async function gridPlusMessage(message: Record<string, unknown>) {
  const response = await sendAccountMessage(message);
  if (!response?.success) throw new Error(response?.error || "Could not reach your GridPlus.");
  return response;
}

export function createGridPlusHardwareWalletProvider(device: HardwareWalletDevice): HardwareWalletFlowProvider<GridPlusDerivationScheme> {
  return {
    name: "GridPlus", brand: GRIDPLUS_HARDWARE_WALLET_BRAND,
    defaultScheme: "standard", derivationOptions: GRIDPLUS_DERIVATION_OPTIONS,
    copy: {
      initialStatus: "Reading GridPlus addresses…",
      connectedStatus: "Choose the accounts you want to add.",
      addingStatus: "Adding GridPlus accounts…",
      connectError: "Could not connect to your GridPlus.",
      scanError: "Could not read GridPlus addresses.", addError: "Could not add GridPlus accounts.",
      statusLabels: {}, devicePanel: {
        connectedDescription: "Review and approve requests on your GridPlus.",
        readyStatusDescription: "Review and approve requests on your device.",
        disconnectedDescription: "Your signing keys stay on the device. Pairing credentials are encrypted locally.",
        disconnectedStatusDescription: "Keep your GridPlus online and unlocked.",
      },
    },
    operations: {
      getExistingAccounts: () => chrome.runtime.sendMessage({ type: "getAccounts" }).then((accounts) => accounts ?? []),
      connect: async () => device,
      scan: async (input) => (await gridPlusMessage({ type: "gridPlusScan", ...input })).addresses,
      commitAccounts: async (input) => { await gridPlusMessage({ type: "gridPlusImport", ...input }); },
      subscribeStatus: () => () => undefined,
      cancel: async (opId) => { await gridPlusMessage({ type: "gridPlusCancel", opId }); },
    },
  };
}
