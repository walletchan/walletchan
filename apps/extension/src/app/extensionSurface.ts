import { closeSidePanelForWindow } from "../lib/sidePanelControls";

export type ExtensionSurface =
  | "action-popup"
  | "popup-window"
  | "sidepanel"
  | "fullscreen-tab";

export type ExtensionViewKind = "action-popup" | "sidepanel" | "tab" | "unknown";

interface ExtensionViewLookup {
  getViews(fetchProperties?: { type?: "popup" | "tab" }): Window[];
}

interface SurfaceInputs {
  viewKind: ExtensionViewKind;
  currentWindowType?: chrome.windows.windowTypeEnum;
  sidePanelSupported: boolean;
  sidePanelPreferenceEnabled: boolean;
  viewportWidth: number;
  isTopLevel: boolean;
}

/**
 * Classifies the renderer from Chrome's extension-view identity. Viewport size
 * is only a final fallback because a side panel can be shorter than a popup.
 */
export function resolveExtensionSurface({
  viewKind,
  currentWindowType,
  sidePanelSupported,
  sidePanelPreferenceEnabled,
  viewportWidth,
  isTopLevel,
}: SurfaceInputs): ExtensionSurface {
  if (currentWindowType === "popup") return "popup-window";
  if (viewKind === "action-popup") return "action-popup";
  if (viewKind === "tab") return "fullscreen-tab";
  if (viewKind === "sidepanel") return "sidepanel";

  if (viewportWidth > 500 && isTopLevel) return "fullscreen-tab";
  if (sidePanelSupported && sidePanelPreferenceEnabled) return "sidepanel";
  return "action-popup";
}

export function getCurrentExtensionViewKind(
  currentView: Window = window,
  extensionApi: ExtensionViewLookup | undefined =
    typeof chrome !== "undefined" ? chrome.extension : undefined,
): ExtensionViewKind {
  if (typeof extensionApi?.getViews !== "function") return "unknown";

  try {
    if (extensionApi.getViews({ type: "popup" }).includes(currentView)) {
      return "action-popup";
    }
    if (extensionApi.getViews({ type: "tab" }).includes(currentView)) {
      return "tab";
    }

    // index.html is the only remaining foreground renderer and is the
    // manifest's side_panel.default_path.
    return "sidepanel";
  } catch {
    return "unknown";
  }
}

export async function detectExtensionSurface({
  sidePanelSupported,
  sidePanelPreferenceEnabled,
}: {
  sidePanelSupported: boolean;
  sidePanelPreferenceEnabled: boolean;
}): Promise<ExtensionSurface> {
  let currentWindowType: chrome.windows.windowTypeEnum | undefined;
  try {
    currentWindowType = (await chrome.windows.getCurrent()).type;
  } catch {
    currentWindowType = undefined;
  }

  return resolveExtensionSurface({
    viewKind: getCurrentExtensionViewKind(),
    currentWindowType,
    sidePanelSupported,
    sidePanelPreferenceEnabled,
    viewportWidth: window.innerWidth,
    isTopLevel: window.top === window.self,
  });
}

export function applyExtensionSurfaceClass(surface: ExtensionSurface): void {
  document.body.classList.remove(
    "sidepanel-mode",
    "fullscreen-mode",
    "popup-window-mode",
  );

  if (surface === "sidepanel") {
    document.body.classList.add("sidepanel-mode");
  } else if (surface === "fullscreen-tab") {
    document.body.classList.add("fullscreen-mode");
  } else if (surface === "popup-window") {
    document.body.classList.add("popup-window-mode");
  }
}

/** Apply the side-panel viewport before React's first paint. */
export function bootstrapExtensionSurfaceClass(): void {
  if (getCurrentExtensionViewKind() === "sidepanel") {
    applyExtensionSurfaceClass("sidepanel");
  }
}

/** Read the live route even in listeners registered before the user opened a full-tab tool. */
export function walletToolRoute() {
  const { hash } = window.location;
  return hash === "#rescue" || hash === "#portfolio-bundle" ? hash : null;
}

/** Only dismiss the launching surface once its replacement exists. */
export async function openWalletTab(
  path: "index.html" | "index.html#rescue" | "index.html#portfolio-bundle",
  source: ExtensionSurface | undefined,
): Promise<void> {
  const url = chrome.runtime.getURL(path);
  if (source === "fullscreen-tab") {
    window.location.replace(url);
    return;
  }
  // A detached wallet window cannot host a regular browser tab.
  const windowId = source === "popup-window"
    ? (await chrome.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => null))?.id
    : undefined;
  if (source === "popup-window" && windowId === undefined) {
    await chrome.windows.create({ type: "normal", url, focused: true });
  } else {
    const tab = await chrome.tabs.create({ url, active: true, windowId });
    if (source === "sidepanel" && await closeSidePanelForWindow(tab.windowId)) return;
  }
  if (source) window.close();
}

export interface FullscreenReturnTarget {
  tabId: number;
  windowId: number;
  mode: "panel" | "popup";
}

/** Resolve on opening the menu so the selection can open the panel synchronously. */
export async function getFullscreenReturnTarget(): Promise<FullscreenReturnTarget> {
  const [tab, preference] = await Promise.all([
    chrome.tabs.getCurrent(),
    chrome.runtime.sendMessage({ type: "getSidePanelMode" }),
  ]);
  if (tab?.id == null || typeof preference?.enabled !== "boolean") {
    throw new Error("Could not determine the wallet display mode");
  }
  return { tabId: tab.id, windowId: tab.windowId, mode: preference.enabled ? "panel" : "popup" };
}

export async function returnFromFullscreen({ tabId, windowId, mode }: FullscreenReturnTarget) {
  if (mode === "panel") {
    await chrome.sidePanel.open({ windowId });
    if (chrome.runtime.getContexts) {
      // An accepted open request can precede creation of the panel document.
      await new Promise(resolve => setTimeout(resolve, 600));
      const panels = await chrome.runtime.getContexts({
        contextTypes: ["SIDE_PANEL" as chrome.runtime.ContextType],
      });
      // Chromium also reports window-scoped side panels with WINDOW_ID_NONE.
      if (!panels.some(panel => panel.windowId === windowId || panel.windowId === chrome.windows.WINDOW_ID_NONE)) {
        throw new Error("Side panel did not open");
      }
    }
  } else {
    const response = await chrome.runtime.sendMessage({ type: "openPopupWindow" });
    if (!response?.success) throw new Error("Popup did not open");
  }

  const current = await chrome.tabs.getCurrent();
  if (current?.id !== tabId || current.windowId !== windowId) {
    throw new Error("Wallet tab moved");
  }
  if (mode === "panel") {
    const tabs = await chrome.tabs.query({ windowId });
    // Closing the last tab would also tear down the new side panel.
    if (!tabs.some(tab => tab.id !== tabId)) {
      await chrome.tabs.create({ windowId, active: false });
    }
  }
  await chrome.tabs.remove(tabId);
}
