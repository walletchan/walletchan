import { useEffect, useState } from "react";
import { createPasskeyUnlockCredential, isPasskeyUnlockSupported } from "@/lib/passkeyWebAuthn";

export function useOnboardingBiometrics() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [setupFailed, setSetupFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void isPasskeyUnlockSupported().then((supported) => {
      if (active && supported) setEnabled(true);
    });
    return () => { active = false; };
  }, []);

  // The wallet is already committed. Use its fresh master session without
  // sending the password again or retrying account creation on cancellation.
  async function enroll() {
    if (!enabled) return;
    try {
      const preflight = await chrome.runtime.sendMessage({ type: "canSetupPasskeyUnlock" });
      if (!preflight?.success || !preflight.authCeremonyEpoch) {
        setSetupFailed(true);
        return;
      }
      const credential = await createPasskeyUnlockCredential();
      const result = await chrome.runtime.sendMessage({
        type: "setupPasskeyUnlock",
        ...credential,
        authCeremonyEpoch: preflight.authCeremonyEpoch,
      });
      if (!result?.success) setSetupFailed(true);
    } catch {
      setSetupFailed(true);
    }
  }

  return { enabled, setEnabled, enroll, setupFailed };
}
