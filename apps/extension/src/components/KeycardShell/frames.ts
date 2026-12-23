import { Buffer } from "buffer";
import { UR, URDecoder, UREncoder } from "@ngraveio/bc-ur";
import { decode } from "cborg";
import { bytesToHex } from "viem";

export function requestFrames(payload: string) {
  const encoder = new UREncoder(new UR(Buffer.from(payload.slice(2), "hex"), "eth-sign-request"), 180);
  return encoder.encodeWhole().map(frame => frame.toUpperCase());
}

export function shellScanner(type: "crypto-hdkey" | "eth-signature") {
  const decoder = new URDecoder();
  let count = 0;
  let stream = "";
  return (text: string) => {
    if (text.length > 1100 || ++count > 128) throw new Error("Scan too long. Start again.");
    const match = /^ur:([a-z-]+)\/(?:(\d{1,5})-(\d{1,2})\/)?((?:[a-z]{2})+)$/i.exec(text.toLowerCase());
    if (!match || match[1] !== type) throw new Error(type === "crypto-hdkey"
      ? "Scan the Ethereum account QR from your Shell." : "Scan the signature QR from your Shell.");
    if (stream && !match[2]) throw new Error("Mixed QR frames.");
    if (match[2]) {
      // Bound the actual fountain header before the decoder allocates any slots.
      const part = decode(URDecoder.decode("ur:bytes/" + match[4]).cbor, { allowIndefinite: false });
      if (!Array.isArray(part)) throw new Error("Invalid QR frame.");
      const [index, total, size, checksum, bytes] = part;
      const id = [total, size, checksum].join("/");
      if (part.length !== 5 || index !== Number(match[2]) || total !== Number(match[3]) ||
          index < 1 || total < 2 || total > 16 || !Number.isSafeInteger(size) || size < 1 || size > 512 ||
          !Number.isSafeInteger(checksum) || checksum < 0 || checksum > 0xffffffff || !(bytes instanceof Uint8Array) || !bytes.length ||
          Math.ceil(size / bytes.length) !== total || (stream && id !== stream)) throw new Error("Invalid or mixed QR frames.");
      stream = id;
    }
    decoder.receivePart(text);
    if (decoder.isError()) throw new Error("Incomplete QR. Try again.");
    return decoder.isSuccess() ? bytesToHex(decoder.resultUR().cbor) : undefined;
  };
}
