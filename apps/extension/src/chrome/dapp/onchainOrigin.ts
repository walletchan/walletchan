// Permission keys are never accepted as evidence of the sending document.
export function onchainOrigin(name: string): string | null {
  if (
    name.length > 253 ||
    !/^(?:(?:[a-z0-9-]{1,63}\.)+(?:eth|wei|gwei)|0x[a-f0-9]{40})$/.test(name)
  )
    return null;
  return "onchain://" + name;
}

export function viewerName(url?: string): string | null {
  if (
    !url?.startsWith("chrome-extension://") ||
    !url.startsWith(chrome.runtime.getURL("viewer.html") + "?")
  )
    return null;
  const name = new URL(url).searchParams.get("name");
  return name && onchainOrigin(name) ? name : null;
}

export function viewerSenderName(
  sender: chrome.runtime.MessageSender,
): string | null {
  if (
    sender.frameId !== 0 ||
    !sender.documentId ||
    sender.tab?.id == null ||
    !sender.url ||
    sender.url !== sender.tab.url
  )
    return null;
  return viewerName(sender.url);
}

// The viewer prefixes each generated approval ID with Chrome's document UUID.
// A reload of the same name must not inherit a still-open approval.
export async function matchesViewerDocument(
  origin: string,
  tabId: number,
  id: string,
): Promise<boolean> {
  if (!origin.startsWith("onchain://")) return true;
  const documentId = id.split("_")[0];
  if (!id.includes("_") || !documentId || !chrome.runtime.getContexts)
    return false;
  const contexts = await chrome.runtime
    .getContexts({ documentIds: [documentId], tabIds: [tabId], frameIds: [0] })
    .catch(() => []);
  return contexts.some(
    (context) =>
      viewerName(context.documentUrl) === origin.slice("onchain://".length),
  );
}

export function dappLaunchUrl(origin: string): string {
  const name = origin.slice("onchain://".length);
  if (onchainOrigin(name) !== origin) return origin;
  return chrome.runtime.getURL("viewer.html?name=" + name);
}
