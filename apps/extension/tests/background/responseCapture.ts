export function responseCapture(events?: string[]) {
  let resolve!: (value: unknown) => void;
  const response = new Promise<unknown>((done) => {
    resolve = done;
  });
  return {
    response,
    sendResponse(value?: unknown) {
      events?.push("response");
      resolve(value);
    },
  };
}

export function captureRoute<Route>(
  invoke: (respond: (response?: unknown) => void) => Route,
): Promise<{ response: unknown; route: Route }> {
  return new Promise((resolve) => {
    // A synchronous reply can arrive before the router returns its channel state.
    const route = invoke((response) => {
      queueMicrotask(() => resolve({ response, route }));
    });
  });
}
