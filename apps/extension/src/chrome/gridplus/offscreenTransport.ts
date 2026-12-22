import { GridPlusDeviceError } from "./errors";
import { withHardwareOffscreenRequest } from "../hardware/offscreenManager";

interface OffscreenWindowClient {
  url: string;
  postMessage(message: unknown, transfer: MessagePort[]): void;
}

/** Target one offscreen client; runtime.sendMessage would expose secrets to UI listeners. */
export async function sendGridPlusOffscreen(message: Record<string, unknown>): Promise<unknown> {
  return withHardwareOffscreenRequest(async () => {
    const scope = globalThis as unknown as { clients: { matchAll(options: { type: string; includeUncontrolled: boolean }): Promise<OffscreenWindowClient[]> } };
    const clients = await scope.clients.matchAll({ type: "window", includeUncontrolled: true });
    const target = clients.find((client) => client.url === chrome.runtime.getURL("offscreen.html"));
    if (!target) throw new Error("Hardware signing document is unavailable.");
    const channel = new MessageChannel();
    return new Promise((resolve, reject) => {
      const close = () => { clearTimeout(timer); channel.port1.close(); channel.port2.close(); };
      const timer = setTimeout(() => { close(); reject(new GridPlusDeviceError("timeout")); }, 125_000);
      channel.port1.onmessage = (event) => { close(); resolve(event.data); };
      channel.port1.onmessageerror = () => { close(); reject(new Error("Invalid Gridplus transport response.")); };
      try { target.postMessage(message, [channel.port2]); }
      catch (error) { close(); reject(error); }
    });
  });
}
