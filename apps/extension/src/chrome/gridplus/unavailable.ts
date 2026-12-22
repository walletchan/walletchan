/** Fail-closed release boundary while GridPlus is experimental/Chromium-only. */
const unavailable = (): never => { throw new Error("GridPlus is not enabled in this build."); };
export const withGridPlusClient = unavailable;
export const ensureGridPlusSigningSession = unavailable;
export const signPreparedGridPlusTransaction = unavailable;
export const captureGridPlusPairingGuard = unavailable;
export const signAndBroadcastGridPlusTransaction = unavailable;
export const signGridPlusAuthorization = unavailable;
export const signGridPlusSignatureRequest = unavailable;
export const signGridPlusTypedDataForAccount = unavailable;
export const cancelGridPlusOperation = async () => false;
export const routeGridPlusMessage = () => ({ handled: false as const });
