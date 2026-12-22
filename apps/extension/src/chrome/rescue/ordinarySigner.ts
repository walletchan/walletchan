import { keccak256, recoverTransactionAddress, type Hex, type TransactionSerialized } from "viem";
import { getAccounts } from "../accounts/repository";
import { rescueOnly } from "./policy";

// Pass the transaction chain at nonce-consuming boundaries. A private relay's
// pending nonce is invisible to the public RPC, even after the local cache expires.
export async function requireOrdinarySigner(address: string, chainId?: number) {
  const accounts = await getAccounts();
  const signer = address.toLowerCase();
  if (accounts.some((a) => a.compromised && a.address.toLowerCase() === signer)) throw new Error(rescueOnly);
  if (chainId === undefined) return;
  const now = Math.floor(Date.now() / 1000);
  for (const account of accounts) {
    const window = account.rescueWindows?.[chainId];
    if (window && window.expires > now && window.payer.toLowerCase() === signer)
      throw new Error(
        "This gas payer has a rescue pending on this network. Wait for its submission window to close.",
      );
  }
}

// An ambiguous Safe/Bunker retry can outlive the original review. Never rely
// on the current account selection to identify the signer of persisted bytes.
// Call under the wallet-secret operation lock through the broadcast boundary.
export async function requireOrdinaryRetrySigner(raw: Hex, hash: Hex, chainId: number, expected?: string) {
  let sender: string;
  try {
    if (keccak256(raw) !== hash.toLowerCase()) throw new Error();
    sender = await recoverTransactionAddress({ serializedTransaction: raw as TransactionSerialized });
  } catch {
    // Parsing errors can include signed bytes. Keep them out of poller logs.
    throw new Error("Could not verify the prepared transaction");
  }
  if (expected && sender.toLowerCase() !== expected.toLowerCase())
    throw new Error("The original transaction was signed by a different gas payer");
  await requireOrdinarySigner(sender, chainId);
}
