declare const __WALLETCHAN_TREZOR_ENABLED__: boolean;

/** Build-time release boundary; tests/default development remain enabled. */
export const TREZOR_BUILD_ENABLED =
  typeof __WALLETCHAN_TREZOR_ENABLED__ === "undefined" ||
  __WALLETCHAN_TREZOR_ENABLED__;

declare const __WALLETCHAN_GRIDPLUS_ENABLED__: boolean;
/** Experimental opt-in until physical-device acceptance is recorded. */
export const GRIDPLUS_BUILD_ENABLED =
  typeof __WALLETCHAN_GRIDPLUS_ENABLED__ !== "undefined" && __WALLETCHAN_GRIDPLUS_ENABLED__;
