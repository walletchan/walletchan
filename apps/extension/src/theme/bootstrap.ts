// Mirror the theme in synchronous storage for the first paint. Async
// hydration corrects stale or missing preferences after React mounts.

import { loadSelectedThemeId } from "./useThemeSelection";
import { DEFAULT_THEME_ID, isThemeId, type ThemeId } from "./tokens";

export const LOCALSTORAGE_THEME_KEY = "selectedThemeId";

function readLocalStorageThemeId(): ThemeId {
  try {
    const cached = window.localStorage.getItem(LOCALSTORAGE_THEME_KEY);
    if (isThemeId(cached)) return cached;
  } catch {
    // localStorage may be unavailable in some Chrome contexts; ignore.
  }
  return DEFAULT_THEME_ID;
}

/**
 * Apply the active theme ID to `<html data-theme=...>` synchronously, then
 * reconcile against `chrome.storage.local` asynchronously (in case the user
 * changed themes from a different popup window).
 */
export function bootstrapThemeAttribute(): void {
  if (typeof document === "undefined") return;

  // 1. Synchronous: read localStorage mirror, set the attribute.
  const initial = readLocalStorageThemeId();
  document.documentElement.dataset.theme = initial;

  // 2. Async: pull the canonical value from chrome.storage and update if it
  //    differs. This handles the (rare) case where localStorage and
  //    chrome.storage drifted apart.
  loadSelectedThemeId()
    .then((stored) => {
      if (stored !== initial) {
        document.documentElement.dataset.theme = stored;
        try {
          window.localStorage.setItem(LOCALSTORAGE_THEME_KEY, stored);
        } catch {
          // ignore
        }
      }
    })
    .catch(() => {
      // Storage failures shouldn't break the app.
    });
}
