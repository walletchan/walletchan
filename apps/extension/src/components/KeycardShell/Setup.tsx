import { Box, Button, Text, VStack } from "@chakra-ui/react";
import { useEffect, useState, type ReactNode } from "react";
import { MAX_SHELL_ACCOUNTS_PER_IMPORT } from "@/chrome/keycardShell/identity";
import { parseShellExport } from "@/chrome/keycardShell/derive";
import { sendPrivateAccountMessage } from "@/lib/privateAccountMessage";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "../ui";
import AddHardwareWalletFlow, { type HardwareWalletFlowLayoutParts } from "../HardwareWallet/AddHardwareWalletFlow";
import { HardwareWalletSetupShell } from "../HardwareWallet/HardwareWalletSetupShell";
import { HardwareWalletLogo } from "../HardwareWallet/HardwareWalletLogo";
import type { HardwareWalletAccountSelection, HardwareWalletFlowProvider } from "../HardwareWallet/types";
import { Scanner } from "./Scanner";
import { shellBrand } from "./brand";

function shellProvider(exportHex: string): HardwareWalletFlowProvider<"export"> {
  const { derive, deviceId } = parseShellExport(exportHex);
  const first = derive(0);
  return {
    selectionLimit: MAX_SHELL_ACCOUNTS_PER_IMPORT,
    fitAddressToWidth: true, name: shellBrand.name, brand: shellBrand, defaultScheme: "export", derivationOptions: [],
    copy: {
      initialStatus: "Reading accounts…", connectedStatus: "Choose accounts", addingStatus: "Adding accounts…",
      connectError: "Scan the account QR again.", scanError: "Could not read accounts.", addError: "Could not add accounts.",
      statusLabels: {}, devicePanel: {
        connectedLabel: "QR scanned", connectedDescription: "", readyStatusDescription: "Compare the addresses below with your Shell.",
        disconnectedDescription: "", disconnectedStatusDescription: "Reading the Ethereum export…",
      },
    },
    operations: {
      getExistingAccounts: async () => await chrome.runtime.sendMessage({ type: "getAccounts" }) ?? [],
      connect: async () => ({ deviceId, deviceLabel: shellBrand.name, deviceModel: shellBrand.name }),
      scan: async ({ startIndex, count }) => Array.from({ length: count }, (_, i) => startIndex + i === 0 ? first : derive(startIndex + i)),
      subscribeStatus: () => () => undefined,
      commitAccounts: async selection => {
        const reply = await sendPrivateAccountMessage({ type: "addKeycardShellAccounts", ...selection, exportHex });
        if (!reply.success) throw new Error(reply.error || "Unable to add Keycard Shell accounts.");
      },
    },
  };
}

export type ShellSelection = HardwareWalletAccountSelection & { exportHex: string };

export default function Setup({ onBack, onComplete, onCollect, renderLayout }: {
  onBack(): void;
  onComplete(): Promise<void>;
  onCollect?(selection: ShellSelection): Promise<void>;
  renderLayout?(parts: HardwareWalletFlowLayoutParts): ReactNode;
}) {
  const [scan, setScan] = useState<{ provider: ReturnType<typeof shellProvider>; exportHex: string }>();
  const [reading, setReading] = useState(false);
  useEffect(() => {
    if (!scan) return;
    const timeout = setTimeout(() => { setReading(false); setScan(undefined); }, 600_000);
    return () => clearTimeout(timeout);
  }, [scan]);
  if (scan) {
    const flow = <AddHardwareWalletFlow provider={scan.provider} autoConnect showDevicePanelHeading={false}
      onComplete={() => void onComplete()} onBack={onBack} commitAccounts={onCollect ? selection => onCollect({ ...selection, exportHex: scan.exportHex }) : undefined} renderLayout={renderLayout} />;
    return renderLayout ? flow : <HardwareWalletSetupShell>{flow}</HardwareWalletSetupShell>;
  }
  // Keep setup and retries centered. Only the live preview needs the extra space.
  const introHeight = renderLayout ? "calc(100dvh - 340px)" : "90%";
  const content = <VStack
    minH={introHeight}
    justify="center"
    spacing={7}
    sx={{ "&:has(video)": { minH: 0, gap: 5 } }}
    textAlign="center"
    py={4}
  >
    <HardwareWalletLogo brand={shellBrand} w="116px" />
    <Text maxW="360px" fontSize="sm">Unlock your Shell and display the Ethereum account QR for connecting a wallet.</Text>
    <Text color="fg.secondary" fontSize="sm">Your camera reads the QR locally. Your keys stay on the card.</Text>
    {reading && <Box w="full"><Scanner type="crypto-hdkey" label="Start camera" onRead={hex => setScan({ provider: shellProvider(hex), exportHex: hex })} /></Box>}
  </VStack>;
  const primaryAction = reading ? null : <Button variant="brand" w="full" onClick={() => setReading(true)}>Scan account QR</Button>;
  if (renderLayout) return <>{renderLayout({ content, primaryAction })}</>;
  return <HardwareWalletSetupShell><AppScreen>
    <AppHeader title="Connect Keycard Shell" onBack={onBack} />
    <ScreenBody pt={5}>{content}</ScreenBody>
    {primaryAction && <StickyActionBar primaryAction={primaryAction} />}
  </AppScreen></HardwareWalletSetupShell>;
}
