import { rescueWindowMessage } from "@/chrome/rescue/windowMessage";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { WarningTwoIcon } from "@chakra-ui/icons";
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  Box,
  Button,
  Text,
} from "@chakra-ui/react";
import type { Account } from "@/chrome/types";
import { ListItem, ListItemContent, ListItemDescription, ListItemMedia, ListItemTitle } from "@/components/ui";
import { RescueDiagram } from "./RescueDiagram";

export function CompromisedSetting({ account, identity, updated }: {
  account: Account;
  identity: ReactNode;
  updated: () => Promise<void>;
}) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [retryAt, setRetryAt] = useState(0);
  useEffect(() => {
    if (!confirm || !retryAt) return;
    const tick = () => {
      const message = rescueWindowMessage(retryAt);
      setError(message);
      if (!message) setRetryAt(0);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [confirm, retryAt]);
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const removing = !!account.compromised;
  const close = () => {
    if (!busy) setConfirm(false);
  };
  async function change() {
    setBusy(true);
    setError("");
    try {
      const response = await chrome.runtime.sendMessage({
        type: "setCompromised",
        accountId: account.id,
        enabled: !removing,
      });
      if (!response?.success) {
        if (Number.isFinite(response?.retryAt)) setRetryAt(response.retryAt);
        return setError(response?.error || "Could not change this setting.");
      }
      await updated();
      setConfirm(false);
    } catch {
      setError("Reopen account settings and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <ListItem interactive aria-haspopup="dialog" onClick={() => { setError(""); setConfirm(true); }}>
        <ListItemMedia>
          <WarningTwoIcon boxSize={5} color={removing ? "status.warning.emphasis" : "fg.secondary"} />
        </ListItemMedia>
        <ListItemContent>
          <ListItemTitle>{removing ? "Remove compromised flag" : "Mark as compromised"}</ListItemTitle>
          <ListItemDescription>{removing ? "Resume standard transactions" : "Use a separate gas payer"}</ListItemDescription>
        </ListItemContent>
      </ListItem>
      <AlertDialog isOpen={confirm} leastDestructiveRef={cancelRef} onClose={close} isCentered scrollBehavior="inside">
        <AlertDialogOverlay bg="surface.overlay" />
        <AlertDialogContent w="calc(100% - 2rem)" maxW="360px">
          <AlertDialogHeader as="h2" fontSize="lg" px={4} pb={2}>
            {removing ? "Remove compromised flag?" : "Mark as compromised?"}
          </AlertDialogHeader>
          <AlertDialogBody px={4}>
            {identity}
            <Text fontSize="sm" mt={4}>
              {removing
                ? "Only remove the flag if it was a mistake. Anyone with the key still has access."
                : "Transactions use a separate gas payer and your Rescue settings. You can still sign messages."}
            </Text>
            {!removing && (
              <Box mt={4} mx={-1.5}>
                <RescueDiagram />
              </Box>
            )}
            {error && <Text role="alert" mt={3} fontSize="sm" color="status.error.emphasis">{error}</Text>}
          </AlertDialogBody>
          <AlertDialogFooter gap={2} px={4}>
            <Button ref={cancelRef} flex={1} px={2} fontSize="sm" variant="secondary" isDisabled={busy} onClick={close}>
              Cancel
            </Button>
            <Button flex={1.35} minW="max-content" px={3} fontSize="sm" variant="brand" isLoading={busy} isDisabled={!!retryAt} onClick={change}>
              {removing ? "Remove flag" : "Mark account"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
