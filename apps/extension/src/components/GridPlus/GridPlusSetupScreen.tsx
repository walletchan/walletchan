import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Box, Button, FormControl, FormLabel, Input, VStack } from "@chakra-ui/react";
import { AppHeader, AppScreen, ScreenBody, ScreenSection, StickyActionBar } from "@/components/ui";
import { HardwareWalletSetupShell } from "@/components/HardwareWallet/HardwareWalletSetupShell";
import AddHardwareWalletFlow, { type HardwareWalletFlowLayoutParts } from "@/components/HardwareWallet/AddHardwareWalletFlow";
import type { HardwareWalletDevice, HardwareWalletAccountSelection } from "@/components/HardwareWallet/types";
import { createGridPlusHardwareWalletProvider, gridPlusMessage } from "./gridPlusFlowAdapter";

export default function GridPlusSetupScreen({ onBack, onComplete, onCollect, onboarding = false, renderLayout }: { onBack(): void; onComplete(): Promise<void>; onCollect?(selection: HardwareWalletAccountSelection): Promise<void>; onboarding?: boolean; renderLayout?(parts: HardwareWalletFlowLayoutParts): ReactNode }) {
  const [deviceId, setDeviceId] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<HardwareWalletDevice | null>(null);
  const [paired, setPaired] = useState<HardwareWalletDevice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const op = useRef<string | null>(null);
  const mounted = useRef(true);
  const ticket = useRef<string | null>(null);
  const retained = useRef(false);
  useEffect(() => { mounted.current = true; return () => {
    mounted.current = false;
    if (onboarding && !retained.current && ticket.current) void chrome.runtime.sendMessage({ type: "gridPlusCancel", deviceId: ticket.current }).catch(() => undefined);
    if (op.current) void chrome.runtime.sendMessage({ type: "gridPlusCancel", opId: op.current }).catch(() => undefined);
  }; }, [onboarding]);
  const provider = useMemo(() => paired ? createGridPlusHardwareWalletProvider(paired) : null, [paired]);

  const connect = async () => {
    setBusy(true); setError("");
    const opId = crypto.randomUUID(); op.current = opId;
    try {
      const response = pending
        ? await gridPlusMessage({ type: "gridPlusPair", deviceId: pending.deviceId, code, opId })
        : await gridPlusMessage({ type: onboarding ? "gridPlusOnboardingBegin" : "gridPlusBegin", deviceId: deviceId.trim(), opId });
      if (!mounted.current) {
        if (onboarding) void chrome.runtime.sendMessage({ type: "gridPlusCancel", deviceId: response.deviceId }).catch(() => undefined);
        return;
      }
      ticket.current = response.deviceId;
      if (pending || response.paired) { setPaired(response); setCode(""); }
      else setPending(response);
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "Could not connect to your Gridplus.");
    } finally { if (mounted.current) setBusy(false); op.current = null; }
  };

  if (provider) {
    const flow = <AddHardwareWalletFlow renderLayout={renderLayout} provider={provider} commitAccounts={onCollect ? async (selection) => { retained.current = true; try { await onCollect(selection); } catch (error) { retained.current = false; throw error; } } : undefined} autoConnect onBack={onBack} onComplete={() => void onComplete()} />;
    return renderLayout ? flow : <HardwareWalletSetupShell>{flow}</HardwareWalletSetupShell>;
  }
  const content = (
        <ScreenSection title={pending ? "Pair your Gridplus" : "Your Gridplus"}
          description={pending ? "Enter the pairing code shown on the device screen." : "Keep your Gridplus online and unlocked. Find its device ID on the device."}>
          <VStack align="stretch" spacing={4}>
            <FormControl>
              <FormLabel htmlFor={pending ? "gridplus-code" : "gridplus-device"}>{pending ? "Pairing code" : "Device ID"}</FormLabel>
              <Input id={pending ? "gridplus-code" : "gridplus-device"} autoComplete="off" spellCheck={false}
                value={pending ? code : deviceId} maxLength={pending ? 8 : 6} isDisabled={busy}
                onChange={(event) => pending ? setCode(event.target.value) : setDeviceId(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter" && !busy) void connect(); }} />
            </FormControl>
            {error && <Box role="alert" color="status.error.fg">{error}</Box>}
          </VStack>
        </ScreenSection>
  );
  const primaryAction = <Button w="full" variant="brand" isLoading={busy}
        isDisabled={pending ? code.length < 6 : deviceId.trim().length !== 6} onClick={() => void connect()}>
        {pending ? "Pair Gridplus" : "Connect"}
      </Button>;
  if (renderLayout) return <>{renderLayout({ content, primaryAction })}</>;
  return <HardwareWalletSetupShell><AppScreen><AppHeader title="Connect Gridplus" onBack={onBack} /><ScreenBody pt={5}>{content}</ScreenBody><StickyActionBar primaryAction={primaryAction} /></AppScreen></HardwareWalletSetupShell>;
}
