import { BundleBody } from "./BundleBody";
import { BlockieAvatar } from "@/components/AccountIdentity";
import { BundleSkeleton } from "./BundleSkeleton";
import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { Box, Button, Divider, HStack, Icon, Text, VStack } from "@chakra-ui/react";
import { keyframes } from "@emotion/react";
import { EditIcon } from "@chakra-ui/icons";
import { feeTiers } from "@walletchan/shared/feeTiers";
import type { Account } from "@/chrome/types";
import AccountPickerScreen from "@/components/AccountPicker/AccountPickerScreen";
import { legendIndex } from "@/chrome/staking/bundleAccess";
import { RankBadge, useRankColor } from "@/components/Staking/FeeTiers";
import { FullScreenPickerLayer } from "@/components/FullScreenPickerLayer";
import { useBundleRanks } from "./useBundleRanks";
import type { RefreshAttempt } from "./refresh";
import { AppHeader, AppScreen } from "@/components/ui";
import { BundleOwnerIdentity } from "./BundleOwner";
import { createDemoBundle } from "./demo";
import { BundleContent, BundleOverview } from "./BundleOverview";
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

const twinkle = keyframes`
  0%, 65%, 100% { opacity: .75; transform: scale(.88); }
  80% { opacity: 1; transform: scale(1.08); }
`;

function ExploreDemoButton({ onClick }: { onClick: () => void }) {
  const stars = (
    <Icon
      aria-hidden boxSize="20px" viewBox="0 0 24 24" fill="currentColor" color="accent.highlight"
      sx={{
        "@media (prefers-reduced-motion: no-preference)": {
          "& path": {
            transformBox: "fill-box", transformOrigin: "center",
            animation: `${twinkle} 2.8s ease-in-out infinite`,
          },
          "& path:nth-of-type(2)": { animationDelay: "350ms" },
          "& path:nth-of-type(3)": { animationDelay: "650ms" },
        },
      }}
    >
      <path d="M9 4C10.3 10.5 11.5 11.7 18 13C11.5 14.3 10.3 15.5 9 22C7.7 15.5 6.5 14.3 0 13C6.5 11.7 7.7 10.5 9 4Z" />
      <path d="M18 0Q18.8 4.2 23 5Q18.8 5.8 18 10Q17.2 5.8 13 5Q17.2 4.2 18 0Z" />
      <path d="M20 15Q20.5 18.5 24 19Q20.5 19.5 20 23Q19.5 19.5 16 19Q19.5 18.5 20 15Z" />
    </Icon>
  );
  return (
    <Button w="full" variant="outline" bg="surface.raisedHover" borderColor="border.default"
      color="fg.primary" leftIcon={stars} onClick={onClick} _hover={{ borderColor: "fg.secondary" }}>
      Explore demo data
    </Button>
  );
}

type Props = Omit<ComponentProps<typeof BundleOverview>, "refresh" | "attempt"> & {
  onDemo: (eligible: string[]) => void;
  accounts: Account[];
  onStake: (account: Account) => Promise<void>;
  onEdit: () => void;
};

export function BundleAccess({ accounts, onStake, onEdit, onDemo, ...props }: Props) {
  const { access, check } = useBundleRanks(props.bundle.addresses);
  const [attempt, setAttempt] = useState<RefreshAttempt>({ force: false });
  // A focus or account event can supersede the check started by Refresh.
  // Consume the request once, when the latest check settles.
  const requested = useRef<RefreshAttempt>();
  const refresh = useCallback((force: RefreshAttempt["force"] = false) => {
    requested.current = { force };
    void check();
  }, [check]);
  useEffect(() => {
    const next = requested.current;
    requested.current = undefined;
    if (next && access && Object.keys(access.ranks).length) setAttempt(next);
  }, [access]);
  if (access === undefined) return <BundleSkeleton stage="tier" />;
  if (access === null) return (
    <BundlePreview>
      <Text role="alert">Couldn’t verify your tier.</Text>
      <Button onClick={check}>Retry</Button>
    </BundlePreview>
  );
  if (Object.keys(access.ranks).length) return <BundleOverview {...props} attempt={attempt} refresh={refresh} />;
  return (
    <BundlePreview>
      <LegendHeading />
      <Text fontWeight="600" fontSize="lg">Unlock Portfolio Bundle</Text>
      <Text textAlign="center" color="fg.secondary" fontSize="sm">
        Add a Legend or higher account to this bundle to unlock.
      </Text>
      <UnlockActions accounts={accounts} eligible={access.eligible} onStake={onStake} onEdit={onEdit} />
      <HStack w="full" color="fg.secondary" fontSize="xs" spacing={3}>
        <Divider /><Text>or</Text><Divider />
      </HStack>
      <ExploreDemoButton onClick={() => onDemo(access.eligible)} />
    </BundlePreview>
  );
}

type UnlockProps = Pick<Props, "accounts" | "onStake" | "onEdit"> & { eligible: string[] };

function UnlockActions({ accounts, eligible, onStake, onEdit, inline }: UnlockProps & { inline?: boolean }) {
  const [picking, setPicking] = useState(false);
  const [failed, setFailed] = useState(false);
  const candidates = accounts.filter(a => eligible.includes(a.id));
  const edit = (
    <Button variant={candidates.length ? inline ? "outline" : "ghost" : "brand"}
      leftIcon={<EditIcon />} flex={inline ? 1 : undefined} onClick={onEdit}>Edit bundle</Button>
  );
  return (
    <>
      {failed && <Text role="alert">Couldn’t select account. Try again.</Text>}
      <Box display="flex" flexDirection={inline ? "row" : "column"} gap={2} w="full">
        {inline && edit}
        {candidates.length > 0 && (
          <Button variant="brand" flex={inline ? 1 : undefined} onClick={() => setPicking(true)}>Stake WCHAN</Button>
        )}
        {!inline && edit}
      </Box>
      {picking && candidates.length > 0 && (
        <FullScreenPickerLayer>
          <AccountPickerScreen title="Choose account to stake from" accounts={candidates} activeAccount={null}
            selectionOnly onBack={() => setPicking(false)}
            onAccountSelect={account => void onStake(account).catch(() => { setFailed(true); setPicking(false); })} />
        </FullScreenPickerLayer>
      )}
    </>
  );
}

export function BundleDemo({ onBack, ...actions }: UnlockProps & { onBack: () => void }) {
  const [demo] = useState(() => createDemoBundle());
  const [hideValue, setHideValue] = useState(false);
  return (
    <AppScreen>
      <AppHeader maxW="640px" mx="auto" title="Demo bundle" onBack={onBack} trailing={<Text fontSize="xs" color="fg.secondary">Sample data</Text>} />
      <BundleBody>
        <VStack align="stretch" spacing={4}>
          <BundleContent
            bundle={demo.bundle}
            model={demo.model}
            hideValue={hideValue}
            toggleHideValue={() => setHideValue(value => !value)}
            ownerAvatar={address => <BlockieAvatar address={address} size={28} />}
            ownerIdentity={address => <BundleOwnerIdentity address={address} name={demo.names.get(address)} />}
          />
        </VStack>
      </BundleBody>
      <VStack as="footer" w="full" maxW="640px" mx="auto" borderTopWidth="1px" borderColor="border.default" bg="surface.raised" p={4} spacing={3}>
        <HStack justify="space-between" w="full" flexWrap="wrap">
          <Text fontSize="sm" fontWeight="500">
            <Text as="strong" fontWeight="800">Like what you see?</Text> Unlock Portfolio Bundle
          </Text>
          <LegendHeading />
        </HStack>
        {!actions.accounts.some(account => actions.eligible.includes(account.id)) && (
          <Text fontSize="sm" color="fg.secondary">Edit your bundle to add a Legend or higher account.</Text>
        )}
        <UnlockActions {...actions} inline />
      </VStack>
    </AppScreen>
  );
}
