/** Offline preview builds only. The fixture has no extension worker or real credentials. */
export async function sendPrivateAccountMessage<T = any>(message: Record<string, unknown>): Promise<T> {
  if (chrome.runtime.id !== "walletchan-preview") throw new Error("Expected the offline wallet fixture");
  return chrome.runtime.sendMessage(message);
}

export const sendAccountMessage = sendPrivateAccountMessage;
