import assert from "node:assert/strict";
import test from "node:test";
import {
  getCurrentExtensionViewKind,
  openWalletTab,
  type ExtensionSurface,
  resolveExtensionSurface,
} from "../../src/app/extensionSurface";

test("short side panels keep side-panel layout instead of falling back to popup", () => {
  assert.equal(
    resolveExtensionSurface({
      viewKind: "sidepanel",
      currentWindowType: "normal",
      sidePanelSupported: true,
      sidePanelPreferenceEnabled: true,
      viewportWidth: 360,
      isTopLevel: true,
    }),
    "sidepanel",
  );
});

test("side-panel preference is a height-independent fallback", () => {
  assert.equal(
    resolveExtensionSurface({
      viewKind: "unknown",
      currentWindowType: "normal",
      sidePanelSupported: true,
      sidePanelPreferenceEnabled: true,
      viewportWidth: 320,
      isTopLevel: true,
    }),
    "sidepanel",
  );
});

test("extension view identity separates action popups, tabs, and side panels", () => {
  const currentView = {} as Window;
  const otherView = {} as Window;

  assert.equal(
    getCurrentExtensionViewKind(currentView, {
      getViews: ({ type } = {}) =>
        type === "popup" ? [currentView] : [],
    }),
    "action-popup",
  );
  assert.equal(
    getCurrentExtensionViewKind(currentView, {
      getViews: ({ type } = {}) =>
        type === "tab" ? [currentView] : [],
    }),
    "tab",
  );
  assert.equal(
    getCurrentExtensionViewKind(currentView, {
      getViews: () => [otherView],
    }),
    "sidepanel",
  );
});

test("detached popup windows override tab-like view identity", () => {
  assert.equal(
    resolveExtensionSurface({
      viewKind: "tab",
      currentWindowType: "popup",
      sidePanelSupported: true,
      sidePanelPreferenceEnabled: true,
      viewportWidth: 900,
      isTopLevel: true,
    }),
    "popup-window",
  );
});

test("Rescue reuses a full tab and dismisses compact launchers only after opening a tab", async (t) => {
  const events: string[] = [];
  const url = "chrome-extension://walletchan/index.html#rescue";
  let failOpen = false;
  let panelAvailable = true;
  let normalWindow: number | undefined = 9;
  const api = {
    runtime: { getURL: (path: string) => "chrome-extension://walletchan/" + path },
    tabs: {
      create: async (options: chrome.tabs.CreateProperties) => {
        assert.equal(options.url, url);
        assert.equal(options.active, true);
        events.push("open:" + (options.windowId ?? "current"));
        if (failOpen) throw new Error("Could not open a tab");
        return { windowId: options.windowId ?? 42 };
      },
    },
    sidePanel: {
      get close() {
        return panelAvailable ? async ({ windowId }: { windowId: number }) => {
          events.push("panel:" + windowId);
        } : undefined;
      },
    },
    windows: {
      getLastFocused: async () => ({ id: normalWindow }),
      create: async (options: chrome.windows.CreateData) => {
        assert.equal(options.url, url);
        assert.equal(options.type, "normal");
        events.push("new-window");
      },
    },
  };
  const globals = globalThis as Record<string, unknown>;
  const original = { chrome: globals.chrome, window: globals.window };
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete globals[key];
      else globals[key] = value;
    }
  });
  globals.chrome = api;
  globals.window = {
    location: { replace: (target: string) => events.push("replace:" + target) },
    close: () => events.push("dismiss"),
  };

  const launch = (source: ExtensionSurface) => openWalletTab("index.html#rescue", source);
  await launch("fullscreen-tab");
  assert.deepEqual(events.splice(0), ["replace:" + url]);
  await launch("sidepanel");
  assert.deepEqual(events.splice(0), ["open:current", "panel:42"]);
  panelAvailable = false;
  await launch("sidepanel");
  assert.deepEqual(events.splice(0), ["open:current", "dismiss"]);
  await launch("action-popup");
  assert.deepEqual(events.splice(0), ["open:current", "dismiss"]);
  await launch("popup-window");
  assert.deepEqual(events.splice(0), ["open:9", "dismiss"]);
  normalWindow = undefined;
  await launch("popup-window");
  assert.deepEqual(events.splice(0), ["new-window", "dismiss"]);
  failOpen = true;
  await assert.rejects(launch("sidepanel"), /Could not open/);
  assert.deepEqual(events, ["open:current"]);
});
