// Only a failed read or a lagging chain view can defer a funded send.
// Authorization, simulation and plan errors must never enter this path.
export class RefillReadPending extends Error {}

// Only wallet-authored text crosses from RPC/provider failures to the UI.
const reasons = new Map<string,string>([
  ["Swap simulation failed","The swap would fail. Check the amounts and gas limit."],
  ["Call reverted","This transaction would fail. Review it before retrying."],
  ["Refill no longer applicable","This refill no longer covers gas. Refresh the quote."],
  ["Gas Tank permission required","Allow this account to use a Gas Tank first."],
  ["Gas Tank permissions changed","Gas Tank access changed. Review your selection."],
  ["Duplicate Gas Tank name","Choose a different name. A Gas Tank already uses this one."],
  ["Seed changed","Gas Tank changed. Reopen it and try again."],
  ["Device signing failed","Signing was cancelled or failed. Check your device and try again."],
  ["No eligible seed","Top up to set up your Gas Tank."],
  ["No eligible account","This account can’t use Gas Tank."],
  ["Master access required","Unlock your wallet to use Gas Tank."],
  ["Empty tank","Top up your Gas Tank first."],
  ["Price unavailable","Couldn’t get the network token price. Try again."],
  ["Insufficient transfer balance","Gas Tank covers gas only. Check the transfer amount."],
  ["Insufficient USDC","Top up your Gas Tank first."],
  ["Refresh gas","Gas costs changed. Refresh the quote."],
  ["Refresh quote","Refresh the Gas Tank quote."],
  ["Refresh refill","Refresh the Gas Tank quote."],
  ["Refresh swap quote","Refresh the swap before requesting a refill."],
  ["Refill fee too high","Refill fees exceed the $0.10 limit."],
  ["Refill balance too low","Not enough in Gas Tank for a larger refill."],
  ["Refill too small","Relay couldn’t quote a larger refill on this network."],
  ["Relay busy","Too many quote requests. Try again in a minute."],
  ["Relay unavailable","Relay couldn’t quote this refill. Try again."],
  ["Base unavailable","Check your Base RPC in network settings."],
  ["Unexpected network","Your Base RPC returned the wrong network."],
  ["Endpoint changed","The network RPC changed after confirmation."],
  ["Network changed","Check the selected network and its RPC."],
  ["Network unavailable","Gas Tank is unavailable on this network."],
  ["Invalid network","Check the source network and Base RPC."],
  ["Unverified refill","Couldn’t verify this Relay route. Refresh the quote."],
  ["Top up reverted","The top up would fail. Check the amount and balance."],
  ["Already pending","This transaction is already pending. Check Activity."],
  ["Base state changed","Your Gas Tank changed. Refresh the quote."],
  ["Refill nonce reserved","This account has a pending gas refill. Wait for it to finish and try again."],
  ["Nonce changed","The account nonce changed. Review the transaction again."],
  ["Gas fee changed","The approved gas fee is no longer sufficient."],
  ["Swap fee changed","The approved swap gas fee is no longer sufficient."],
  ["Request changed","The account or transaction authorization changed."],
  ["Split batch changed","The transaction batch changed."],
  ["Gas plan changed","The approved gas settings changed."],
  ["Swap steps changed","The approved swap steps changed."],
  ["Delegate unavailable","The smart account delegate is unavailable."],
  ["Delegation changed","The account delegation changed."],
  ["Swap quote expired","The swap quote expired."],
  ["Expired","Quote expired. Refresh the quote."],
  ["Quote expired","Quote expired. Refresh the quote."],
]);
export function tankError(error: unknown, fallback: string) {
  if (!(error instanceof Error)) return fallback;
  const message = error.message;
  if (/^(Tank busy|Refill pending|Refill in progress|A withdrawal is pending)/.test(message))
    return "Another Gas Tank transaction is pending. Check Activity.";
  if (/^(Invalid Base swap|Unsupported Base swap|Unverified Base refill)/.test(message))
    return "Couldn’t verify this Base swap. Refresh the quote.";
  if (/^(Insufficient USDC for the withdrawal|Leave enough USDC)/.test(message))
    return "Leave room for the network fee or choose Max.";
  if (/RPC|fetch failed|HTTP request failed|timed out/i.test(message))
    return "Couldn’t reach the network. Check your RPC and try again.";
  return reasons.get(message) ?? fallback;
}

// Some RPCs do not implement state overrides. Preserve actual execution failures.
export function unavailableSimulation(error: unknown) {
  if (error instanceof Error && /revert|out of gas|invalid opcode/i.test(error.message))
    throw Error("Call reverted");
  return null;
}
