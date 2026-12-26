import type { SignatureMethod } from "../requests/pendingSignatureStorage";

export function assertSupportedSignatureMethod(method: SignatureMethod): void {
  if (method === "eth_sign") {
    throw new Error(
      "eth_sign is deprecated and unsafe; use personal_sign or eth_signTypedData_v4",
    );
  }
  if (method === "eth_signTypedData") {
    throw new Error(
      "eth_signTypedData (v1) is deprecated; please use eth_signTypedData_v4",
    );
  }
}

export function isSignatureMethod(method: string): method is SignatureMethod {
  return (
    method === "personal_sign" ||
    method === "eth_sign" ||
    method === "eth_signTypedData" ||
    method === "eth_signTypedData_v3" ||
    method === "eth_signTypedData_v4"
  );
}
