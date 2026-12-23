import { useEffect, useState } from "react";
import { HStack, Text, VStack } from "@chakra-ui/react";

import type { KeycardShellAccount, LedgerAccount, TrezorAccount, GridPlusAccount } from "@/chrome/types";
import {
  ListItem,
  ListItemContent,
  ListItemDescription,
  ListItemTitle,
  ListSurface,
  ScreenSection,
} from "@/components/ui";

interface StoredHardwareDevice {
  label: string;
  model: string;
}

interface HardwareAccountDetailsProps {
  account: KeycardShellAccount | LedgerAccount | TrezorAccount | GridPlusAccount;
}

export default function HardwareAccountDetails({
  account,
}: HardwareAccountDetailsProps) {
  const [device, setDevice] = useState<StoredHardwareDevice | null>(null);

  useEffect(() => {
    if (account.type === "keycardShell") { setDevice({ label: "Keycard Shell", model: "QR · " + account.deviceId }); return; }
    if (account.type === "gridplus") { setDevice({ label: "Gridplus", model: "" }); return; }
    let active = true;
    const messageType =
      account.type === "ledger" ? "getLedgerDevices" : "getTrezorDevices";
    void chrome.runtime
      .sendMessage({ type: messageType })
      .then((devices: Record<string, StoredHardwareDevice> | undefined) => {
        if (active) setDevice(devices?.[account.deviceId] ?? null);
      })
      .catch(() => {
        if (active) setDevice(null);
      });
    return () => {
      active = false;
    };
  }, [account.deviceId, account.type]);

  const providerName = account.type === "keycardShell" ? "Keycard Shell" : account.type === "gridplus" ? "Gridplus" : account.type === "ledger" ? "Ledger" : "Trezor";

  return (
    <ScreenSection
      title="Hardware wallet"
    >
      <ListSurface>
        <ListItem>
          <ListItemContent>
            <ListItemTitle>{device?.label || providerName}</ListItemTitle>
            {account.type !== "gridplus" && <ListItemDescription>
              {device?.model || `${providerName} model unavailable`}
            </ListItemDescription>}
          </ListItemContent>
        </ListItem>
        <ListItem>
          <ListItemContent>
            <ListItemTitle>Derivation path</ListItemTitle>
            <VStack spacing={0} align="stretch">
              <Text color="fg.secondary" fontFamily="mono" fontSize="sm">
                {account.hdPath}
              </Text>
              <HStack spacing={1}>
                <ListItemDescription>Account index</ListItemDescription>
                <Text color="fg.secondary" fontFamily="mono" fontSize="sm">
                  {account.hdIndex}
                </Text>
              </HStack>
            </VStack>
          </ListItemContent>
        </ListItem>
      </ListSurface>
    </ScreenSection>
  );
}
