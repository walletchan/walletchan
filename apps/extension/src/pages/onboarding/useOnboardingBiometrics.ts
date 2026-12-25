import { useEffect, useState } from "react";
import { createPasskeyUnlockCredential, isPasskeyUnlockSupported } from "@/lib/passkeyWebAuthn";

export function useOnboardingBiometrics() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [enrolling, setEnrolling] = useState(false);
  const [setupFailed, setSetupFailed] = useState(false);

  useEffect(() => {
    let active = true;
    // An unresponsive platform check must not block password-only setup.
    const timeout = window.setTimeout(() => {
      active = false;
      setSupported(false);
    }, 5000);
    void isPasskeyUnlockSupported().then((available) => {
      if (!active) return;
      window.clearTimeout(timeout);
      setSupported(available);
    });
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, []);

  // The wallet is already committed. Use its fresh master session without
  // sending the password again or retrying account creation on cancellation.
  async function enroll() {
    if (!supported || !enabled) return;
    setEnrolling(true);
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
    } finally {
      setEnrolling(false);
    }
  }

  return {
    checking: supported === null,
    enabled: supported ? enabled : null,
    setEnabled, enroll, enrolling, setupFailed,
  };
}
