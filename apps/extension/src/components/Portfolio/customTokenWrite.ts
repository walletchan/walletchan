export async function sendCustomTokenWrite(
  message: Record<string, unknown>,
): Promise<void> {
  const response = await new Promise<{ success: boolean; error?: string }>(
    (resolve) => {
      chrome.runtime.sendMessage(message, resolve);
    },
  );
  if (!response?.success) {
    throw new Error(response?.error || "Failed to save token");
  }
}
