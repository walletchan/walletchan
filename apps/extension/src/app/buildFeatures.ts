declare const __WALLETCHAN_TREZOR_ENABLED__: boolean;

/** Build-time release boundary; tests/default development remain enabled. */
export const TREZOR_BUILD_ENABLED =
  typeof __WALLETCHAN_TREZOR_ENABLED__ === "undefined" ||
  __WALLETCHAN_TREZOR_ENABLED__;

declare const __WALLETCHAN_FIREFOX_BUILD__: boolean;
/** Chromium bundles include the offscreen signer. Unconfigured runtimes fail closed. */
export const GRIDPLUS_BUILD_ENABLED =
  typeof __WALLETCHAN_FIREFOX_BUILD__ !== "undefined" && !__WALLETCHAN_FIREFOX_BUILD__;

/** Keep stored Shell accounts readable until Firefox camera QA is complete. */
export const KEYCARD_SHELL_BUILD_ENABLED =
  typeof __WALLETCHAN_FIREFOX_BUILD__ === "undefined" || !__WALLETCHAN_FIREFOX_BUILD__;
