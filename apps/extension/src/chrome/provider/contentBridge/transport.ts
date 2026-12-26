// Set once by the packaged viewer. Ordinary content scripts keep their
// browser-provided origin and existing opaque request IDs.
let viewer: { documentId: string; origin: string } | undefined;

export function bindViewerTransport(documentId: string, origin: string): void {
  if (viewer) throw new Error("Viewer already bound");
  viewer = { documentId, origin };
}

export function providerOrigin(): string {
  return viewer?.origin ?? window.location.origin;
}

export function providerRequestId(): string {
  return (viewer ? viewer.documentId + "_" : "") + crypto.randomUUID();
}

export function post(type: string, msg: Record<string, unknown>): void {
  window.postMessage({ type, msg }, "*");
}

export function providerTransaction(message: Record<string, unknown>) {
  const { from, to, data, value, chainId, gas, gasPrice, maxFeePerGas, maxPriorityFeePerGas } = message;
  return {
    from, to, data, value, chainId,
    ...(gas ? { gas } : {}),
    ...(gasPrice ? { gasPrice } : {}),
    ...(maxFeePerGas ? { maxFeePerGas } : {}),
    ...(maxPriorityFeePerGas ? { maxPriorityFeePerGas } : {}),
  };
}
