import type { PublicClient } from "viem";

import { allowancePairKey } from "./approvalAllowanceState";
import type { ApprovalIntent, ApprovalSimulationCall } from "./approvalIntents";
import { buildFallbackApprovalChanges, projectApprovalChange } from "./approvalProjection";
import { MAX_APPROVAL_DECODE_CALLS } from "./constants";
import { simulateResidualAllowanceStates } from "./residualAllowanceSimulation";
import type { ApprovalChange } from "./types";

/**
 * With no runtime logs we can check known ERC-20 grants, but can never
 * guarantee complete discovery. Replay only a single transaction or an
 * atomic sequence. Installing the simulator would replace a self-call target.
 */
export async function projectStaticApprovalFallback(
  client: PublicClient,
  calls: ApprovalSimulationCall[],
  ownerAddress: string,
  intents: ApprovalIntent[],
): Promise<ApprovalChange[]> {
  const owner = ownerAddress.toLowerCase();
  const grants = new Map<string, ApprovalIntent>();
  for (const intent of intents) {
    if (intent.system === "erc20" && intent.grantLike &&
        intent.owner.toLowerCase() === owner && intent.tokenAddress.toLowerCase() !== owner) {
      grants.set(allowancePairKey(intent), intent);
    }
  }
  if (
    !grants.size || !calls.length || calls.length > MAX_APPROVAL_DECODE_CALLS ||
    calls.some(call =>
      !call.to || call.to.toLowerCase() === owner ||
      !/^0x(?:[0-9a-f]{2})*$/i.test(call.data ?? "0x") ||
      !/^(?:0x[0-9a-f]+|[0-9]+)$/i.test(call.value ?? "0x0")
    )
  ) return buildFallbackApprovalChanges(intents);

  const blockNumber = await client.getBlockNumber({ cacheTime: 0 }).catch(() => null);
  if (blockNumber === null) return buildFallbackApprovalChanges(intents);
  const states = await simulateResidualAllowanceStates({
    client, calls, ownerAddress, blockNumber, candidates: [...grants.values()],
  });
  if (!states.allSuccess) return buildFallbackApprovalChanges(intents);

  // A failed pre-read must keep the warning even when the final read is zero.
  // Preserve every unverified grant, including repeated requests and Permit2.
  const projected: ApprovalChange[] = [];
  for (const intent of intents) {
    const key = allowancePairKey(intent);
    const before = states.before.get(key);
    const after = states.after.get(key);
    if (!before || !after) {
      projected.push(...buildFallbackApprovalChanges([intent]));
    } else if (grants.get(key) === intent) {
      const { change } = projectApprovalChange(intent, before, after, null);
      if (change) projected.push(change);
    }
  }
  return projected;
}
