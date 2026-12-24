import { useEffect, useRef, useState, type ReactNode } from "react";
import { Box, Button, Checkbox, Flex, Spinner, Text, VStack } from "@chakra-ui/react";
import { CheckIcon, CopyIcon, RepeatIcon } from "@chakra-ui/icons";
import { AppHeader, AppScreen, ListSurface, ScreenBody, StickyActionBar } from "@/components/ui";
import { QRCodeSVG } from "qrcode.react";
import type { Account } from "@/chrome/types";
import { truncateAddress } from "@/lib/addressUtils";
import { sendPrivateAccountMessage } from "@/lib/privateAccountMessage";

function ReconnectAddress({ address }: { address: string }) {
  return (
    <Flex as="span" w="full" align="center" justify="space-between" gap={2}>
      <Text as="span" fontSize="xs" fontWeight="600" color="fg.secondary">Address</Text>
      <Text as="span" fontSize="sm" fontFamily="mono" whiteSpace="nowrap" title={address} aria-label={address}>
        {truncateAddress(address)}
      </Text>
    </Flex>
  );
}

function CopyUriButton({ uri }: { uri: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (status === "idle") return;
    const timer = setTimeout(() => setStatus("idle"), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(uri);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <Button variant="ghost" size="sm" color={status === "failed" ? "status.error.emphasis" : "accent.secondary"}
      leftIcon={status === "copied" ? <CheckIcon /> : <CopyIcon />} onClick={copy}>
      <span aria-live="polite">{status === "copied" ? "Copied" : status === "failed" ? "Copy failed" : "Copy URI"}</span>
    </Button>
  );
}

async function command(action: string, id?: string, addresses?: string[], expectedId?: string, initializationId?: string, resumeBatches = false) {
  const result = await sendPrivateAccountMessage({ type: "walletConnectAccount", action, id, addresses, expectedId, initializationId, resumeBatches });
  if (!result?.success) throw new Error(result?.error || "Unable to connect");
  return result;
}

export type WalletConnectSelection = { id: string; addresses: string[] };

export type WalletConnectLayout = (content: ReactNode, action?: ReactNode, saving?: boolean) => ReactNode;

type Props = { renderLayout?: WalletConnectLayout; previous?: WalletConnectSelection | null; onBack: () => void } & (
  | { initializationId: string; onCollect: (selection: WalletConnectSelection) => void; expected?: never; onAdded?: never }
  | { initializationId?: never; onCollect?: never; expected?: { id: string; address: string }; onAdded: (a: Account) => void }
);

export function WalletConnectSetup({ onBack, onAdded, expected, initializationId, onCollect, previous, renderLayout }: Props) {
  const retained = useRef<string>();
  const [generation, refresh] = useState(0);
  const [pair, setPair] = useState<{ id: string; uri: string }>();
  const [addresses, setAddresses] = useState<string[]>();
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [pendingBatches, setPendingBatches] = useState<string[]>([]);
  const resumeBatches = selected.some(address => pendingBatches.includes(address));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const resume = generation === 0 ? previous : null;
    let closed = false;
    let id: string | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const cancel = () => { if (id && retained.current !== id) void command("cancel", id, undefined, undefined, initializationId).catch(() => {}); };
    const fail = (cause: Error) => { if (!closed) setError(cause.message); };
    const poll = async () => {
      const result = await command("status", id, undefined, undefined, initializationId);
      if (closed) return;
      if (result.waiting) timer = setTimeout(() => void poll().catch(fail), 1200);
      else if (result.addresses?.length) {
        const target = expected?.address.toLowerCase();
        if (target && !result.addresses.includes(target)) {
          setError("That wallet did not share the requested address. Select it in your wallet and try again.");
          return;
        }
        const choices = target ? [target] : result.addresses;
        setPendingBatches(result.pendingBatchAddresses ?? []);
        setAddresses(choices);
        setSelected(resume ? resume.addresses.filter(a => choices.includes(a)) : choices.length === 1 ? choices : []);
      } else setError("No EVM accounts were shared.");
    };
    setError("");
    setPair(undefined);
    setAddresses(undefined);
    setSelected([]);
    const start = resume ? Promise.resolve({ id: resume.id, uri: "" }) :
      command("start", undefined, undefined, undefined, initializationId);
    void start.then(result => {
      id = result.id;
      if (closed) return cancel();
      setPair(result);
      return poll();
    }).catch(fail);
    return () => { closed = true; clearTimeout(timer); cancel(); };
  }, [generation, previous, initializationId, expected?.address, expected?.id]);

  async function save() {
    if (!pair) return;
    if (onCollect) {
      retained.current = pair.id;
      onCollect({ id: pair.id, addresses: selected });
      return;
    }
    setSaving(true);
    try {
      const result = await command("save", pair?.id, selected, expected?.id, undefined, resumeBatches);
      onAdded(result.account);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save account");
      setSaving(false);
    }
  }

  const action = !error && addresses && (
    <Button variant="brand" size="lg" w="full" isLoading={saving} isDisabled={!selected.length} onClick={save}>
      {onCollect ? "Continue" : expected ? "Reconnect" : "Save accounts"}
    </Button>
  );
  const content = (
    <VStack align="stretch" spacing={5}>
      {error ? (
        <Text role="alert" color="status.error.emphasis" fontSize="sm">{error}</Text>
      ) : addresses ? (
        <>
          <Text color="fg.secondary" fontSize="sm">
            {expected ? "Reconnect this account to continue your review." : "Select the accounts to add to WalletChan."}
          </Text>
          <ListSurface>
            {addresses.map((address, index) => (
              <Box as="li" key={address} borderTopWidth={index ? "1px" : 0} borderColor="border.subtle">
                <Checkbox variant="commitment" w="full" sx={expected ? { "& .chakra-checkbox__label": { flex: 1 } } : undefined} p={4} spacing={3} isChecked={selected.includes(address)} isDisabled={saving}
                  onChange={event => setSelected(event.target.checked ? [...selected, address] : selected.filter(a => a !== address))}>
                  {expected ? <ReconnectAddress address={expected.address} /> :
                    <Text fontSize="sm" fontFamily="mono" wordBreak="break-all">{address}</Text>}
                </Checkbox>
              </Box>
            ))}
          </ListSurface>
        </>
      ) : (
        <>
          {expected ? <ReconnectAddress address={expected.address} /> : (
            <Text color="fg.secondary" fontSize="sm" lineHeight="1.5">
              Scan this code with your wallet. You’ll approve transactions and signatures there.
            </Text>
          )}
          <Box alignSelf="center" w="full" maxW={expected ? "216px" : "256px"} aspectRatio={1} display="grid" placeItems="center">
            {pair?.uri ? (
              <Box bg="white" p={4} borderRadius="xl" w="full">
                <QRCodeSVG title="WalletConnect QR code" size={224} value={pair.uri}
                  style={{ display: "block", width: "100%", height: "auto" }} />
              </Box>
            ) : <Spinner label="Preparing QR code" color="accent.primary" />}
          </Box>
        </>
      )}
      {(pair || error) && (
        <Flex justify="center" wrap="wrap" gap={1}>
          {pair?.uri && !addresses && !error && <CopyUriButton key={pair.id} uri={pair.uri} />}
          <Button variant="ghost" size="sm" color="accent.secondary" leftIcon={<RepeatIcon />}
            isDisabled={saving} onClick={() => refresh(n => n + 1)}>
            {addresses && !error ? "Connect another wallet" : "Refresh QR code"}
          </Button>
        </Flex>
      )}
    </VStack>
  );

  if (renderLayout) return renderLayout(content, action, saving);
  return (
    <AppScreen>
      <AppHeader title={expected ? "Reconnect wallet" : "WalletConnect"} onBack={onBack} isBackDisabled={saving} />
      <ScreenBody pt={5}>{content}</ScreenBody>
      {action && <StickyActionBar primaryAction={action} />}
    </AppScreen>
  );
}
