import assert from "node:assert/strict";
import test from "node:test";
import {
  matchesViewerDocument,
  onchainOrigin,
} from "../../src/chrome/dapp/onchainOrigin";
import {
  authorizeConnectedDappRequest,
  trustedTopLevelDappOrigin,
} from "../../src/chrome/dapp/requestPolicy";
import { normalizeDappOrigin } from "../../src/chrome/requests/dappPermissionStorage";
import { isTrustedWalletUiSender } from "../../src/chrome/trustedWalletUiSender";
import { isAuthorizedEnsBrowsingSender } from "../../src/chrome/ensBrowsing/senderAuthorization";

test("onchain grants belong only to the exact top-level packaged viewer and name", async (t) => {
  const root = "chrome-extension://walletchan/";
  const url = root + "viewer.html?name=example.wei";
  const original = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: {
      runtime: {
        getURL: (path: string) => root + path.replace(/^\//, ""),
        getContexts: async (filter: chrome.runtime.ContextFilter) =>
          filter.documentIds?.[0] === "current" &&
          filter.frameIds?.[0] === 0 &&
          filter.tabIds?.[0] === 5
            ? [{ documentUrl: url }]
            : [],
      },
      storage: {
        local: {
          get: async () => ({
            dappPermissions: { "onchain://example.wei": { approvedAt: 1 } },
          }),
        },
      },
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "chrome", original);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  function sender(href: string) {
    return {
      url: href,
      origin: new URL(href).origin,
      documentId: "current",
      frameId: 0,
      tab: { url: href, id: 5 },
    } as chrome.runtime.MessageSender;
  }
  assert.equal(isTrustedWalletUiSender(sender(url)), false);
  assert.equal(isAuthorizedEnsBrowsingSender("ens-get-theme-tokens", sender(url)), true);
  assert.equal(isAuthorizedEnsBrowsingSender("ens-get-theme-tokens", {
    ...sender(url), frameId: 1,
  }), false);
  assert.equal(isAuthorizedEnsBrowsingSender("ens-get-tab-ctx", sender(url)), false);
  assert.equal(
    isAuthorizedEnsBrowsingSender("ens-viewer-load", sender(url)),
    true,
  );
  assert.equal(
    isAuthorizedEnsBrowsingSender(
      "ens-viewer-load",
      sender(root + "index.html"),
    ),
    false,
  );
  for (const suffix of ["", "&path=/market", "#section"]) {
    assert.deepEqual(
      await authorizeConnectedDappRequest(sender(url + suffix)),
      {
        authorized: true,
        origin: "onchain://example.wei",
        tabId: 5,
      },
    );
  }
  for (const href of [
    url.replace(".wei", ".gwei"),
    url.replace("example", "sub.example"),
    url.replace("walletchan", "different"),
    url.replace("viewer.html", "index.html"),
    url.replace("viewer.html", "onchain-sandbox.html"),
    "onchain://example.wei",
    "https://example.wei",
    "https://example.wei.limo",
  ])
    assert.equal(
      (await authorizeConnectedDappRequest(sender(href))).authorized,
      false,
      href,
    );
  assert.equal(trustedTopLevelDappOrigin({ ...sender(url), frameId: 1 }), null);
  assert.equal(
    trustedTopLevelDappOrigin({ ...sender(url), documentId: undefined }),
    null,
  );
  assert.equal(
    trustedTopLevelDappOrigin({
      ...sender(url),
      tab: sender(url + ".evil").tab,
    }),
    null,
  );
  for (const name of [
    "example.wei.evil",
    "example.wei/",
    "user@foo.wei",
    "foo.wei:80",
    "foo..wei",
    "example.wei?x",
  ]) {
    assert.equal(onchainOrigin(name), null);
    assert.equal(normalizeDappOrigin("onchain://" + name), null);
  }
  assert.equal(
    await matchesViewerDocument("onchain://example.wei", 5, "current_id"),
    true,
  );
  assert.equal(
    await matchesViewerDocument("onchain://example.wei", 5, "old_id"),
    false,
  );
  assert.equal(
    await matchesViewerDocument("onchain://example.gwei", 5, "current_id"),
    false,
  );
  assert.equal(
    await matchesViewerDocument("onchain://example.wei", 6, "current_id"),
    false,
  );
  assert.equal(
    await matchesViewerDocument("onchain://example.wei", 5, "id"),
    false,
  );
});
