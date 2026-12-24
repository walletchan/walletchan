import { useCallback, useState, type ComponentProps } from "react";
import { Button, HStack, Spinner, Text } from "@chakra-ui/react";
import { feeTiers } from "@walletchan/shared/feeTiers";
import type { Account } from "@/chrome/types";
import AccountPickerScreen from "@/components/AccountPicker/AccountPickerScreen";
import { legendIndex } from "@/chrome/staking/bundleAccess";
import { RankBadge, useRankColor } from "@/components/Staking/FeeTiers";
import { FullScreenPickerLayer } from "@/components/FullScreenPickerLayer";
import { useBundleRanks } from "./useBundleRanks";
import { BundleOverview } from "./BundleOverview";
import { BundlePreview } from "./EmptyBundle";

const godTierIndex = feeTiers.findIndex(tier => tier.id === "god-tier");

function LegendHeading() {
  const legend = useRankColor(legendIndex);
  const godTier = useRankColor(godTierIndex);
  return (
    <HStack as="h2" spacing={1} color={legend} fontSize="md" fontWeight="700">
      <RankBadge index={legendIndex} size={20} />
      <HStack as="span" color={godTier}><RankBadge index={godTierIndex} size={20} /></HStack>
      <Text as="span">Legend+</Text>
    </HStack>
  );
}

type Props = Omit<ComponentProps<typeof BundleOverview>, "refresh" | "attempt"> & {
  accounts: Account[];
  onStake: (account: Account) => Promise<void>;
  onEdit: () => void;
};

export function BundleAccess({ accounts, onStake, onEdit, ...props }: Props) {
  const [picking, setPicking] = useState(false);
  const [failed, setFailed] = useState(false);
  const { access, check } = useBundleRanks(props.bundle.addresses);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(async () => {
    if (await check()) setAttempt(n => n + 1);
  }, [check]);
  if (access === undefined) return <Spinner alignSelf="center" label="Checking tier" />;
  if (access === null) return (
    <BundlePreview>
      <Text role="alert">Couldn’t verify your tier.</Text>
      <Button onClick={check}>Retry</Button>
    </BundlePreview>
  );
  if (Object.keys(access.ranks).length) return <BundleOverview {...props} attempt={attempt} refresh={refresh} />;
  const candidates = accounts.filter(a => access.eligible.includes(a.id));
  if (picking && candidates.length) return (
    <FullScreenPickerLayer>
      <AccountPickerScreen title="Choose account to stake from" accounts={candidates} activeAccount={null}
        selectionOnly onBack={() => setPicking(false)}
        onAccountSelect={account => void onStake(account).catch(() => { setFailed(true); setPicking(false); })} />
    </FullScreenPickerLayer>
  );
  return (
    <BundlePreview>
      <LegendHeading />
      <Text fontWeight="600" fontSize="lg">Unlock Portfolio Bundle</Text>
      <Text textAlign="center" color="fg.secondary" fontSize="sm">
        Add a Legend or higher account to this bundle to unlock.
      </Text>
      {failed && <Text role="alert">Couldn’t select account. Try again.</Text>}
      {candidates.length > 0 && <Button variant="brand" w="full" onClick={() => setPicking(true)}>Stake WCHAN</Button>}
      <Button variant={candidates.length ? "ghost" : "brand"} size="sm" onClick={onEdit}>Edit bundle</Button>
    </BundlePreview>
  );
}
