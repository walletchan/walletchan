export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function promiseError(error: any): { success: false; error: unknown } {
  return { success: false, error: error?.message };
}

export function respondWithData(
  request: Promise<any>,
  sendResponse: (response?: any) => void,
): void {
  request
    .then((data) => sendResponse({ success: true, data }))
    .catch((error) => sendResponse(promiseError(error)));
}
