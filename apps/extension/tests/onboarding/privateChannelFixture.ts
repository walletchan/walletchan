import { privateAccountChannel } from "../../src/chrome/background/lifecycle/privateAccountChannel";
import { ACCOUNT_CHANNEL } from "../../src/lib/privateAccountMessage";

/** Exercise the actual ticket and port adapters around a scenario-specific background handler. */
export function installAccountTransport() {
  const root = "chrome-extension://test/";
  const sender = { url: root + "onboarding.html", frameId: 0, documentId: "onboarding" };
  const runtime = chrome.runtime;
  const handler = runtime.sendMessage;
  const channel = privateAccountChannel((message, _sender, respond) => {
    void Promise.resolve(handler(message)).then(respond);
    return true;
  });
  Object.assign(runtime, {
    getURL: (path: string) => new URL(path, root).href,
    sendMessage: (message: any) => message.type === ACCOUNT_CHANNEL
      ? new Promise(resolve => channel.runtime(message, sender, resolve))
      : handler(message),
  });
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL(sender.url) });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
    serviceWorker: { getRegistration: async () => ({ active: {
      scriptURL: root + "static/js/background.js",
      postMessage(data: unknown, ports: MessagePort[]) {
        channel.receive({ data, ports, source: { url: sender.url, frameType: "top-level" }, isTrusted: true } as any);
      },
    } }) },
  } });
}
