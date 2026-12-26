export const ONBOARDING_OWNER_SESSION_KEY = "walletchanOnboardingOwner";

export { isArcBrowser } from "@/lib/arcBrowser";

export function getOrCreateOnboardingOwnerId(): string {
  try {
    const existing = sessionStorage.getItem(ONBOARDING_OWNER_SESSION_KEY);
    if (existing) return existing;
    const created = crypto.randomUUID();
    sessionStorage.setItem(ONBOARDING_OWNER_SESSION_KEY, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}
