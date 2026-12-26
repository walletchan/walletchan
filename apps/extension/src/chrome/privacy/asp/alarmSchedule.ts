import type {
  PrivacyShieldTrackingState,
  StoredPrivacyShieldOperationV1,
} from "../operations/types";

const SCHEDULED_ASP_STATES = new Set<PrivacyShieldTrackingState>([
  "awaiting_asp",
  "asp_unavailable",
  "asp_poi_required",
]);

export function isScheduledPrivacyAspOperation(operation: StoredPrivacyShieldOperationV1): boolean {
  return SCHEDULED_ASP_STATES.has(operation.tracking?.state ?? operation.summary.state);
}

export function hasScheduledPrivacyAspWork(
  operations: readonly StoredPrivacyShieldOperationV1[],
): boolean {
  return operations.some(isScheduledPrivacyAspOperation);
}

export const PRIVACY_ASP_REFRESH_ALARM = "walletchan-privacy-asp-refresh";
export const PRIVACY_ASP_REFRESH_DELAY_MINUTES = 2;

/** Schedule one bounded retry instead of keeping the MV3 worker alive. */
export function schedulePrivacyAspRefresh(): void {
  chrome.alarms.create(PRIVACY_ASP_REFRESH_ALARM, {
    delayInMinutes: PRIVACY_ASP_REFRESH_DELAY_MINUTES,
  });
}

export function clearPrivacyAspRefresh(): void {
  void chrome.alarms.clear(PRIVACY_ASP_REFRESH_ALARM);
}
