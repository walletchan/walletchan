import { ACCOUNT_CHANNEL, ACCOUNT_CHANNEL_TIMEOUT, isPrivateAccountMessage } from "../../../lib/privateAccountMessage";
import { isTrustedWalletUiSender } from "../../trustedWalletUiSender";

export type BackgroundMessageListener = (
  message: any,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: any) => void,
) => boolean;

type Sender = chrome.runtime.MessageSender;
type Delivery = MessageEvent & { waitUntil?: (work: Promise<void>) => void };

/** Bind a direct postMessage to the browser-issued sender, including GridPlus document ownership. */
export function privateAccountChannel(dispatch: BackgroundMessageListener) {
  const pending = new Map<string, { sender: Sender; expires: number; timer: ReturnType<typeof setTimeout> }>();

  const runtime: BackgroundMessageListener = (message, sender, reply) => {
    if (message?.type !== ACCOUNT_CHANNEL) return dispatch(message, sender, reply);
    if (!isTrustedWalletUiSender(sender) || pending.size >= 64) {
      reply({ success: false });
      return false;
    }
    const ticket = crypto.randomUUID();
    const timer = setTimeout(() => pending.delete(ticket), 10_000);
    pending.set(ticket, { sender, expires: Date.now() + 10_000, timer });
    reply({ ticket });
    return false;
  };

  function receive(event: Delivery) {
    if (event.data?.type !== ACCOUNT_CHANNEL || event.ports.length !== 1) return;
    const [port] = event.ports;
    const { ticket, message } = event.data;
    const entry = pending.get(ticket);
    pending.delete(ticket);
    if (entry) clearTimeout(entry.timer);
    const reject = () => { port.postMessage(null); port.close(); };
    const source = event.source as { url?: string; frameType?: string } | null;
    if (!entry || entry.expires <= Date.now() || !event.isTrusted ||
        !isPrivateAccountMessage(message) || !isTrustedWalletUiSender(entry.sender)) {
      return reject();
    }
    const url = new URL(entry.sender.url!);
    if (url.protocol === "moz-extension:") {
      if (event.origin !== location.origin || event.source === window) return reject();
    } else if (source?.frameType !== "top-level" || source.url !== entry.sender.url) {
      return reject();
    }

    const work = new Promise<void>((resolve) => {
      let finished = false;
      const reply = (result?: unknown) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        try { port.postMessage(result); } finally { port.close(); resolve(); }
      };
      const timer = setTimeout(reply, ACCOUNT_CHANNEL_TIMEOUT);
      try {
        if (!dispatch(message, entry.sender, reply)) reply();
      } catch { reply(); }
    });
    event.waitUntil?.(work);
  }
  return { runtime, receive };
}
