import { SELECTED_THEME_STORAGE_KEY } from "@/theme/tokens";
import { setupAddressField } from "./addressField";
import { wireBookmarkAction } from "./bookmarkActions";
import { registerContentUpdateListener } from "./contentUpdates";
import { applyBannerBodyOffset } from "./layout";
import { wireBannerMenu } from "./menuActions";
import { currentPagePath, parseEnsAddressInput } from "./pageState";
import {
  getBannerTabContext,
  getBannerTheme,
  scheduleCacheMetadataCapture,
} from "./transport";
import type { AddressField, BannerTabContext } from "./types";
import { buildBanner, mountedBannerHost, applyViewerTheme, updateBannerTheme } from "./view";

let currentContext: BannerTabContext | null = null;
let currentField: AddressField | null = null;
let inputFocused = false;
let refreshStarState: (() => void) | null = null;

function buildCurrentValue(context: BannerTabContext): string {
  return `${context.ensName}${currentPagePath()}`;
}

async function mountBanner(viewer?: BannerTabContext): Promise<void> {
  const context = viewer ?? await getBannerTabContext();
  if (!context) return;
  currentContext = context;
  if (!viewer) scheduleCacheMetadataCapture(context);
  if (mountedBannerHost()) return;

  const theme = await getBannerTheme();
  const refs = buildBanner(theme);
  if (viewer) applyViewerTheme(theme);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[SELECTED_THEME_STORAGE_KEY]) return;
    void getBannerTheme().then((next) => {
      updateBannerTheme(refs, next);
      if (viewer) applyViewerTheme(next);
    });
  });
  (document.documentElement || document.body).appendChild(refs.host);
  applyBannerBodyOffset();
  refs.urlInput.addEventListener("focus", () => (inputFocused = true));
  refs.urlInput.addEventListener("blur", () => (inputFocused = false));
  const field = setupAddressField(refs.urlInput, {
    shadowRoot: refs.shadow,
    placeholder: "name.eth or name.gwei",
    onSubmit: (text) => {
      const url = parseEnsAddressInput(text);
      if (!url) {
        field.shake();
        return;
      }
      location.assign(url);
    },
    onEscape: () => {
      if (!currentContext) return;
      field.setValue(buildCurrentValue(currentContext));
      refs.urlInput.blur();
    },
  });
  field.setValue(buildCurrentValue(context));
  currentField = field;
  refreshStarState = wireBookmarkAction(refs, context);
  wireBannerMenu(refs, context);
}

function syncFieldFromLocation(): void {
  if (!currentContext || !currentField) return;
  if (!inputFocused) {
    currentField.setValue(buildCurrentValue(currentContext));
  }
  refreshStarState?.();
}

function wireSpaNavigation(): void {
  const onChange = () => {
    if (!mountedBannerHost()) {
      mountBanner().catch(() => undefined);
      return;
    }
    syncFieldFromLocation();
  };
  const patchHistory = (key: "pushState" | "replaceState") => {
    const original = history[key];
    history[key] = function (
      this: History,
      ...args: Parameters<typeof original>
    ) {
      const result = original.apply(this, args as never);
      queueMicrotask(onChange);
      return result;
    } as typeof original;
  };
  patchHistory("pushState");
  patchHistory("replaceState");
  window.addEventListener("popstate", onChange);
  window.addEventListener("hashchange", onChange);
}

export function initializeEnsBanner(): void {
  registerContentUpdateListener();
  wireSpaNavigation();
  mountBanner().catch((error) => {
    console.warn("[ens-banner] mount failed", error);
  });
}

export function initializeViewerBanner(ensName: string): BannerTabContext {
  const context: BannerTabContext = {
    ensName, kind: "web3", value: "", path: currentPagePath(), trustedDirectly: true,
  };
  window.addEventListener("hashchange", syncFieldFromLocation);
  void mountBanner(context);
  return context;
}
