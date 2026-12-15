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
