import { useEffect, useRef, useState } from "react";
import { CheckIcon, RepeatIcon } from "@chakra-ui/icons";
import { Box, Button, FormControl, FormLabel, Input, Modal, ModalBody, ModalCloseButton,
  ModalContent, ModalFooter, ModalHeader, ModalOverlay, Text, VStack } from "@chakra-ui/react";
import { gridPlusMessage } from "./gridPlusFlowAdapter";
import { GridPlusLogo } from "./GridPlusLogo";
export { GRIDPLUS_DISCONNECTED } from "@/lib/gridPlusRecovery";

type Step = "disconnected" | "code" | "done";
function cancel(opId: string) {
  void chrome.runtime.sendMessage({ type: "gridPlusReconnect", step: "cancel", opId }).catch(() => undefined);
}

/** Returning to review never invokes the original signing action. */
export function GridPlusReconnect({ accountId, onRecovered }: { accountId: string; onRecovered(): void }) {
  const [open, setOpen] = useState(true);
  const [step, setStep] = useState<Step>("disconnected");
  const [device, setDevice] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const operation = useRef<string>();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => () => {
    if (operation.current) cancel(operation.current);
    operation.current = undefined;
  }, []);
  useEffect(() => { if (step === "code" && !busy) field.current?.focus(); }, [step, busy]);

  const done = step === "done";
  const pairing = step === "code";
  const valid = !pairing || /^[a-zA-Z0-9]{6,8}$/.test(code);
  const close = () => {
    if (operation.current) cancel(operation.current);
    operation.current = undefined;
    setOpen(false); setBusy(false); setCode(""); setError(""); setStep("disconnected");
    if (done) onRecovered();
  };
  const submit = async () => {
    if (!valid || busy) return;
    if (done) return close();
    const opId = operation.current ?? crypto.randomUUID();
    operation.current = opId;
    setBusy(true); setError("");
    try {
      const result = await gridPlusMessage({ type: "gridPlusReconnect", accountId, opId,
        step: pairing ? "pair" : "connect", ...(pairing ? { code } : {}) });
      if (operation.current !== opId) return;
      if (result.needsCode) {
        setDevice(result.deviceId + (result.customRelay ? " · Custom relay" : " · GridPlus relay"));
        setStep("code");
      } else if (result.reconnected) {
        operation.current = undefined;
        setStep("done");
      } else throw new Error("Reconnect your GridPlus and try again.");
    } catch (cause) {
      if (operation.current !== opId) return;
      cancel(opId);
      operation.current = undefined;
      setStep("disconnected");
      setError(cause instanceof Error ? cause.message : "Reconnect your GridPlus and try again.");
    } finally {
      if (!operation.current || operation.current === opId) { setBusy(false); setCode(""); }
    }
  };
  return <>
    <Button variant="brand" onClick={() => setOpen(true)}>Reconnect</Button>
    <Modal isOpen={open} onClose={close} isCentered size="sm">
      <ModalOverlay bg="surface.overlay" />
      <ModalContent mx={4}>
        <ModalCloseButton aria-label="Close" />
        <ModalHeader textAlign="center" pt={6} pb={2} fontSize="lg">
          <Box display="grid" placeItems="center" mx="auto" mb={3} boxSize="48px" borderRadius="xl"
            bg={done ? "status.success.bg" : "black"} color={done ? "status.success.fg" : "white"}>
            {done ? <CheckIcon boxSize={5} /> : <GridPlusLogo variant="lettermark" w="32px" />}
          </Box>
          {done ? "GridPlus reconnected" : pairing ? "Pair your Lattice1" : "GridPlus disconnected"}
        </ModalHeader>
        <ModalBody pt={0}>
          <VStack align="stretch" spacing={4}>
            <Text fontSize="sm" color="fg.secondary" textAlign="center">
              {done ? "Review the request again before signing." : pairing ? device :
                "Pair your Lattice1 again to continue signing. Your accounts will stay in WalletChan."}
            </Text>
            {pairing && <FormControl id="gridplus-reconnect-code">
              <FormLabel fontSize="sm">Pairing code</FormLabel>
              <Input ref={field} autoComplete="off" autoCapitalize="characters" spellCheck={false}
                placeholder="Code shown on your Lattice1" value={code} maxLength={8} isDisabled={busy}
                onChange={(event) => setCode(event.target.value.trim())}
                onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) void submit(); }} />
            </FormControl>}
            {error && <Text role="alert" textAlign="center" color="status.error.emphasis" fontSize="sm">{error}</Text>}
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button variant="brand" w="full" isDisabled={!valid} isLoading={busy} onClick={() => void submit()}
            leftIcon={step === "disconnected" ? <RepeatIcon /> : undefined}>
            {done ? "Back to review" : pairing ? "Pair GridPlus" : "Reconnect GridPlus"}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  </>;
}
