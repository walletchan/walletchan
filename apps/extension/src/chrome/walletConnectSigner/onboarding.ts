// Rollback can run before the signer SDK has ever been loaded.
let cancel: ((owner: string) => void) | undefined;

export function registerOnboardingPairingCleanup(cleanup: (owner: string) => void) {
  cancel = cleanup;
}

export function cancelOnboardingPairing(owner: string) {
  cancel?.(owner);
}
