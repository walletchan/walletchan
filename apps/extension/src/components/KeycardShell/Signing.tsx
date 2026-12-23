import { Box, Button, Flex, Text, VStack } from "@chakra-ui/react";
import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { startUiKeepaliveHeartbeat } from "@/app/uiKeepalive";
import { getStoredChainName } from "@/lib/chains";
import MiddleTruncatedAddress from "../MiddleTruncatedAddress";
import { CopyButton } from "../CopyButton";
import { RequestChainContext } from "../RequestConfirmation/EstimatedChangesHeading";
import { AppHeader, AppScreen, ScreenBody } from "../ui";
import { HardwareWalletSetupShell } from "../HardwareWallet/HardwareWalletSetupShell";
import { Scanner } from "./Scanner";
import { requestFrames } from "./frames";

type SigningRequest = { address: string; chainId: number; kind: number; frames: string[] };

function SigningDetails({ address, chainId, kind }: SigningRequest) {
  const [chainName, setChainName] = useState("");
  useEffect(() => {
    let active = true;
    getStoredChainName(chainId)
      .catch(() => `Chain ${chainId}`)
      .then(name => { if (active) setChainName(name); });
    return () => { active = false; };
  }, [chainId]);

  return (
    <Box w="full" textAlign="left">
      <Flex align="center" justify="space-between" minH="28px" gap={2} wrap="wrap">
        <Text as="h2" fontSize="lg" fontWeight="700">
          {kind === 2 ? "Typed data request" : kind === 3 ? "Message request" : "Transaction request"}
        </Text>
        {chainName && (
          <Box title={`Chain ID ${chainId}`} maxW="full" overflowWrap="anywhere">
            <RequestChainContext chainId={chainId} chainName={chainName} showPreposition={false} />
          </Box>
        )}
      </Flex>
      <Text mt={2} color="fg.secondary" fontSize="xs" fontWeight="500">Signing account</Text>
      <Flex align="center" justify="space-between" gap={1}>
        <Flex flex={1} minW={0} title={address}>
          <MiddleTruncatedAddress address={address} />
        </Flex>
        <CopyButton value={address} label="Copy signing address" />
      </Flex>
    </Box>
  );
}

export default function Signing() {
  const [request, setRequest] = useState<SigningRequest>();
  const [frame, setFrame] = useState(0);
  const [error, setError] = useState("");
  const [ended, setEnded] = useState("");
  const [reply, setReply] = useState(false);
  const port = useRef<chrome.runtime.Port>();
  useEffect(() => {
    const channel = chrome.runtime.connect({ name: "keycard-shell" });
    port.current = channel;
    const lease = chrome.runtime.connect({ name: "ui-keepalive" });
    const surfaceId = crypto.randomUUID();
    lease.postMessage({ type: "wallet-ui-register", surfaceId });
    const stop = startUiKeepaliveHeartbeat(lease, surfaceId);
    const end = (message: string) => {
      stop();
      lease.disconnect();
      setRequest(undefined);
      setEnded(message);
    };
    channel.onDisconnect.addListener(() => end("Request ended. Return to WalletChan and review again."));
    channel.onMessage.addListener(msg => {
      if (msg.error) end(msg.error);
      else if (msg.done) {
        end("Signature verified. Return to WalletChan.");
        window.close();
      } else if (msg.retry) setError(msg.retry);
      else if (msg.payload) setRequest({ address: msg.address, chainId: msg.chainId, kind: msg.kind, frames: requestFrames(msg.payload) });
    });
    return () => { stop(); lease.disconnect(); channel.disconnect(); };
  }, []);
  useEffect(() => {
    if (!request || reply || request.frames.length < 2) return;
    const timer = setInterval(() => setFrame(n => (n + 1) % request.frames.length), 200);
    return () => clearInterval(timer);
  }, [request, reply]);
  const cancel = () => { port.current?.disconnect(); window.close(); };
  return <HardwareWalletSetupShell><AppScreen>
    <AppHeader title="Sign with Keycard Shell" onBack={cancel} />
    <ScreenBody pt={4} sx={{ "@media (max-height: 600px)": { py: 2 } }}>
      <VStack
        minH="full"
        maxW="400px"
        mx="auto"
        justify="center"
        textAlign="center"
        spacing={4}
        sx={{
          "@media (max-height: 680px)": {
            "&:has(video, svg[role='img'])": { gap: 2 },
            "& video": { maxH: "32vh" },
          },
        }}
      >
        {!request ? <Text role="status">{ended || "Preparing request…"}</Text> : <>
          <SigningDetails {...request} />
          {reply ? <>
            <Text fontSize="sm" py={2}>Show your Shell’s signature QR to the camera.</Text>
            {error && <Text role="alert" color="status.error.emphasis">{error}</Text>}
            <Scanner type="eth-signature" label="Scan signature" onRead={signature => { setError(""); port.current?.postMessage({ signature }); }} />
            <Button variant="secondary" w="full" onClick={() => setReply(false)}>Show request again</Button>
          </> : <>
            <Text>
              {request.frames.length > 1
                ? `Scan all ${request.frames.length} frames with your Shell.`
                : "Scan with your Shell to review and sign."}
            </Text>
            <Box p={6} bg="white" borderRadius="lg" maxW="min(100%, max(288px, 50dvh))">
              <QRCodeSVG role="img" aria-label="Signing request QR code" value={request.frames[frame]} size={320} level="L" style={{ maxWidth: "100%", height: "auto", display: "block" }} />
            </Box>
            <Button variant="brand" w="full" onClick={() => setReply(true)}>Scan signature</Button>
          </>}
        </>}
        <Button variant="ghost" onClick={cancel}>{ended ? "Close" : "Cancel"}</Button>
      </VStack>
    </ScreenBody>
  </AppScreen></HardwareWalletSetupShell>;
}
