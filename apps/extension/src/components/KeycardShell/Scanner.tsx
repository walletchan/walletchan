import { Box, Button, Select, Text, VStack } from "@chakra-ui/react";
import { useEffect, useRef, useState } from "react";
import { shellScanner } from "./frames";

export function Scanner({ type, onRead, label }: {
  type: "crypto-hdkey" | "eth-signature";
  onRead(hex: string): void;
  label: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [running, setRunning] = useState(true);
  const [error, setError] = useState("");
  const [camera, setCamera] = useState("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const callback = useRef(onRead);
  callback.current = onRead;

  // Keep the picker usable between attempts, even when the last camera is gone.
  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media) return;
    const target = video.current;
    let revision = 0;
    const refresh = async () => {
      const current = ++revision;
      const list = await media.enumerateDevices().catch(() => null);
      if (!list || current !== revision) return;
      const cameras = list.filter(device => device.kind === "videoinput" && device.deviceId);
      setDevices(cameras);
      if (!running) setCamera(id => cameras.some(d => d.deviceId === id) ? id : "");
    };
    if (!running) void refresh();
    target?.addEventListener("playing", refresh);
    media.addEventListener("devicechange", refresh);
    return () => {
      revision++;
      target?.removeEventListener("playing", refresh);
      media.removeEventListener("devicechange", refresh);
    };
  }, [running]);

  useEffect(() => {
    const target = video.current;
    if (!running || !target) return;
    let retired = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const scan = shellScanner(type);
    const stop = () => {
      retired = true;
      clearTimeout(timer);
      clearTimeout(timeout);
      stream?.getTracks().forEach(track => track.stop());
      target.srcObject = null;
    };
    const timeout = setTimeout(() => fail("Scan timed out. Start the camera again."), 120_000);
    const pause = () => {
      if (document.hidden) { stop(); setRunning(false); }
    };
    const fail = (reason: string) => { stop(); setRunning(false); setError(reason); };
    if (document.hidden) { pause(); return; }
    document.addEventListener("visibilitychange", pause);
    const start = async () => {
      stream = await navigator.mediaDevices.getUserMedia({
        video: camera ? { deviceId: { exact: camera } } : true, audio: false,
      });
      if (retired) { stream.getTracks().forEach(track => track.stop()); return; }
      target.srcObject = stream;
      await target.play();
      if (retired) return;
      const { default: jsQR } = await import("jsqr");
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      const read = () => {
        if (retired) return;
        if (!stream?.active) {
          setCamera("");
          return fail("Camera disconnected. Choose another camera or try again.");
        }
        if (!target.videoWidth || !target.videoHeight) { timer = setTimeout(read, 100); return; }
        const width = canvas.width = Math.min(960, target.videoWidth);
        const height = canvas.height = Math.round(width * target.videoHeight / target.videoWidth);
        try {
          context.drawImage(target, 0, 0, width, height);
          const frame = jsQR(context.getImageData(0, 0, width, height).data, width, height);
          if (frame) {
            const result = scan(frame.data);
            if (result) { stop(); setRunning(false); callback.current(result); return; }
          }
        } catch {
          return fail(type === "crypto-hdkey" ? "Scan the Ethereum account export from your Shell." : "Check the signature QR and try again.");
        }
        timer = setTimeout(read, 100);
      };
      read();
    };
    void start().catch(cause => {
      if (retired) return;
      setCamera("");
      fail(cause.name === "NotAllowedError" ? "Allow camera access in browser settings and retry."
        : "Camera unavailable. Connect a camera or close other apps using it.");
    });
    return () => { document.removeEventListener("visibilitychange", pause); stop(); };
  }, [running, camera, type]);

  return <VStack spacing={error ? 6 : 3} align="stretch" w="full">
    {running && <Box as="video" ref={video} muted playsInline w="full" maxH="38vh" borderRadius="lg" />}
    {(devices.length > 1 || (!running && devices.length > 0)) && (
      <Select aria-label="Camera" value={camera} onChange={e => setCamera(e.target.value)}>
        <option value="">Default camera</option>
        {devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
      </Select>
    )}
    {error && <Text role="alert" color="status.error.emphasis" fontSize="sm" sx={{ textWrap: "balance" }}>{error}</Text>}
    <Button variant={running ? "secondary" : "brand"} onClick={() => { setError(""); setRunning(!running); }}>
      {running ? "Stop camera" : label}
    </Button>
  </VStack>;
}
