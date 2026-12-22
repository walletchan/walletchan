import { Button, HStack, Text } from "@chakra-ui/react";
import SmartAccountSetupBanner from "@/components/SmartAccountSetupBanner";
import type { useBatchPlan } from "@/hooks/useBatchPlan";

export function BatchSetup({ plan, explorerUrl, onDisable, busy }: {
  plan: ReturnType<typeof useBatchPlan>;
  explorerUrl: string;
  onDisable?: () => void;
  busy: boolean;
}) {
  if (plan.unavailable) return (
    <HStack role="alert" justify="space-between">
      <Text fontSize="xs" color="fg.secondary">Couldn’t verify smart account support.</Text>
      <Button size="sm" variant="outline" isDisabled={busy} onClick={plan.retry}>Retry</Button>
    </HStack>
  );
  if (!plan.needsAuthorization || !plan.delegate) return null;
  return <SmartAccountSetupBanner delegate={plan.delegate} onchainDelegate={plan.onchainDelegate}
    explorerUrl={explorerUrl} onDisable7702={onDisable} isDisabling7702={busy} />;
}
