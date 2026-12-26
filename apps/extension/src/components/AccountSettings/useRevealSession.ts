import { useEffect, useRef, useState } from "react";
import type { PasswordType } from "@/chrome/types";

export function useRevealSession() {
  const [passwordType, setPasswordType] = useState<PasswordType | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isAgentPasswordEnabled, setIsAgentPasswordEnabled] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    chrome.runtime.sendMessage(
      { type: "getPasswordType" },
      (response: { passwordType: PasswordType | null }) => {
        setPasswordType(response.passwordType);
        setIsCheckingSession(false);
        if (response.passwordType !== "agent") {
          setTimeout(() => passwordInputRef.current?.focus(), 100);
        }
      },
    );
    chrome.runtime.sendMessage(
      { type: "isAgentPasswordEnabled" },
      (response: { enabled: boolean }) => {
        setIsAgentPasswordEnabled(response.enabled);
      },
    );
  }, []);

  return { passwordType, isCheckingSession, isAgentPasswordEnabled, passwordInputRef };
}
