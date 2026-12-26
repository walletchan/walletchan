import { updatePrivacyUnshieldTracking } from "./repository";
import type {
  PrivacyUnshieldState,
  PrivacyUnshieldTrackingV1,
  StoredPrivacyUnshieldV1,
} from "./types";

export function advance(
  current: Readonly<PrivacyUnshieldTrackingV1>,
  state: PrivacyUnshieldState,
  patch: Partial<Omit<PrivacyUnshieldTrackingV1, "version" | "revision" | "state" | "updatedAt">> = {},
): PrivacyUnshieldTrackingV1 {
  return {
    ...current,
    ...patch,
    version: 1,
    revision: current.revision + 1,
    state,
    updatedAt: Math.max(Date.now(), current.updatedAt),
  };
}

export async function setState(
  operationId: string,
  state: PrivacyUnshieldState,
  patch: Partial<Omit<PrivacyUnshieldTrackingV1, "version" | "revision" | "state" | "updatedAt">> = {},
): Promise<StoredPrivacyUnshieldV1> {
  const record = await updatePrivacyUnshieldTracking(
    operationId,
    (current) => advance(current, state, patch),
  );
  if (!record) throw new Error("Unshield operation is unavailable");
  return record;
}
