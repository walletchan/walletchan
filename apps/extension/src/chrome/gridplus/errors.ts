// Only these identifiers may cross the offscreen failure boundary. Never use
// relay text to choose a device state or to offer pairing recovery.
const messages = {
  locked: "Unlock your Lattice1 and return to its home screen.",
  offline: "Could not reach your Lattice1. Check that it’s online and the relay is available.",
  busy: "Your Lattice1 is handling another request. Finish or cancel it first.",
  pairingFailed: "Pairing failed. Check the code on your Lattice1 and try again.",
  pairingDisabled: "Enable pairing on your Lattice1 and try again.",
  declined: "Rejected on your Lattice1.",
  timeout: "Your Lattice1 request timed out. Try again.",
  wrongWallet: "Unlock the original wallet or insert the original SafeCard.",
} as const;

type Failure = keyof typeof messages;

export function gridPlusFailure(error: unknown): { ok: false; code?: Failure } {
  if (error instanceof Error) {
    if (error.name === "LatticeResponseError" && "responseCode" in error) {
      // gridplus-sdk 4.0.0 LatticeResponseCode. Permission disabled (135)
      // and stale ephemeral IDs (142) do not establish lost pairing.
      switch (error.responseCode) {
        case 130: return { ok: false, code: "busy" };
        case 131:
        case 137: return { ok: false, code: "timeout" };
        case 132: return { ok: false, code: "declined" };
        case 133: return { ok: false, code: "pairingFailed" };
        case 134: return { ok: false, code: "pairingDisabled" };
        case 138: return { ok: false, code: "wrongWallet" };
        case 139: return { ok: false, code: "locked" };
      }
    }
    if (error.name === "GridPlusRelayTimeout") return { ok: false, code: "timeout" };
    if (error.name === "GridPlusRelayUnavailable") return { ok: false, code: "offline" };
  }
  return { ok: false };
}

export class GridPlusDeviceError extends Error {
  constructor(readonly code: Failure) {
    super(messages[code]);
  }
}

export function gridPlusRequestError(code: unknown): Error {
  return typeof code === "string" && Object.prototype.hasOwnProperty.call(messages, code)
    ? new GridPlusDeviceError(code as Failure)
    : new Error("Gridplus request failed. Check the device and try again.");
}

export function gridPlusDeviceMessage(error: unknown): string | undefined {
  return error instanceof GridPlusDeviceError ? messages[error.code] : undefined;
}
