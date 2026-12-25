// Replace only the live SDK boundary in this isolated test process. Keep the
// pending route, authorization checks, durable outbox and result bridge real.
export async function resolve(specifier, context, nextResolve) {
  if (specifier.endsWith("/walletConnect/client") ||
      (context.parentURL?.endsWith("/walletConnect/resultBridge.ts") && specifier === "./client")) {
    return {url:import.meta.url,shortCircuit:true};
  }
  return nextResolve(specifier,context);
}

export async function isWalletConnectSessionActive(topic) {
  return topic === "synthetic";
}

export async function ensureWalletKit() {
  return {
    async respondSessionRequest(response) {
      const {deliveries = []} = await chrome.storage.local.get("deliveries");
      await chrome.storage.local.set({deliveries:[...deliveries,response]});
    },
  };
}
