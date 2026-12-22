import { LatticeSetupGuide } from "./LatticeSetupGuide";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Box, Button, FormControl, FormHelperText, FormErrorMessage, Input } from "@chakra-ui/react";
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
  const input = useRef<HTMLInputElement>(null);
  const op = useRef<string | null>(null);
  const mounted = useRef(true);
  const ticket = useRef<string | null>(null);
  const retained = useRef(false);
  useEffect(() => { mounted.current = true; return () => {
    mounted.current = false;
    if (onboarding && !retained.current && ticket.current) void chrome.runtime.sendMessage({ type: "gridPlusCancel", deviceId: ticket.current }).catch(() => undefined);
    if (op.current) void chrome.runtime.sendMessage({ type: "gridPlusCancel", opId: op.current }).catch(() => undefined);
  }; }, [onboarding]);
  useEffect(() => {
    if (pending && !busy && !paired) input.current?.focus({ preventScroll: true });
  }, [pending, busy, paired]);
  const provider = useMemo(() => paired ? createGridPlusHardwareWalletProvider(paired) : null, [paired]);

  const valid = pending ? code.length >= 6 : deviceId.trim().length === 6;
  const connect = async () => {
    if (!valid || op.current) return;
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
      if (mounted.current) setError(cause instanceof Error ? cause.message : "Could not connect to your GridPlus.");
    } finally { if (mounted.current) setBusy(false); op.current = null; }
  };

  if (provider) {
    const flow = <AddHardwareWalletFlow renderLayout={renderLayout} showDevicePanelHeading={false} provider={provider} commitAccounts={onCollect ? async (selection) => { retained.current = true; try { await onCollect(selection); } catch (error) { retained.current = false; throw error; } } : undefined} autoConnect onBack={onBack} onComplete={() => void onComplete()} />;
    return renderLayout ? flow : <HardwareWalletSetupShell>{flow}</HardwareWalletSetupShell>;
  }
  const inputId = pending ? "gridplus-code" : "gridplus-device";
  const inputLabel = pending ? "Pairing code" : "Device ID";
  const content = (
    <ScreenSection display="flex" flexDirection="column" minH={onboarding ? undefined : "100%"}
      title={inputLabel}>
      <FormControl id={inputId} isInvalid={!!error} display="flex" flexDirection="column" flex={1}>
        <Input ref={input} key={inputId} id={inputId} aria-label={inputLabel} autoComplete="off"
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          fontFamily="mono" letterSpacing="0.12em" fontSize="lg"
          placeholder={pending ? "6–8 characters" : "6 characters"}
          _placeholder={{ letterSpacing: "normal", fontFamily: "body", fontSize: "md", color: "fg.muted" }}
          value={pending ? code : deviceId} maxLength={pending ? 8 : 6} isDisabled={busy}
          onChange={(event) => {
            setError("");
            if (pending) setCode(event.target.value);
            else setDeviceId(event.target.value);
          }}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) void connect(); }} />
        {error && <FormErrorMessage role="alert">{error}</FormErrorMessage>}
        <Box display="flex" flexDirection="column" alignItems="center" justifyContent="center"
          flex={1} mt={4} py={onboarding ? 3 : 2}>
          <LatticeSetupGuide pairing={!!pending} />
          <FormHelperText color="fg.secondary" fontSize="sm" mt={3} textAlign="center" maxW="340px">
            {pending ? "Use the code shown on your Lattice1." : (
              <>Keep your Lattice1 online and unlocked. Tap <strong>Device ID</strong> on the home screen.</>
            )}
          </FormHelperText>
        </Box>
      </FormControl>
    </ScreenSection>
  );
  const primaryAction = (
    <Button w="full" variant="brand" isLoading={busy} isDisabled={!valid} onClick={() => void connect()}>
      {pending ? "Pair GridPlus" : "Connect"}
    </Button>
  );
  if (renderLayout) return <>{renderLayout({ content, primaryAction })}</>;
  return <HardwareWalletSetupShell><AppScreen><AppHeader title="Connect GridPlus" onBack={onBack} /><ScreenBody pt={5}>{content}</ScreenBody><StickyActionBar primaryAction={primaryAction} /></AppScreen></HardwareWalletSetupShell>;
}
