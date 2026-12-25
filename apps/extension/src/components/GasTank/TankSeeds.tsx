import { useEffect, useRef, useState } from "react";
import { Box, Button, Flex, Stack, Text } from "@chakra-ui/react";
import { CheckIcon, ChevronRightIcon } from "@chakra-ui/icons";
import { tankSeedId } from "@/constants/gasTank";
import { useSeedBackupState } from "../SeedBackup/useSeedBackupState";
import { SettingsScreenFrame } from "../Settings/SettingsScreenFrame";
import { Fuel } from "./TankOverview";

export function useTankSeeds() {
  const { groups, isLoading, error } = useSeedBackupState();
  const [selected, setSelected] = useState<string | null>();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const busy = useRef(false);
  useEffect(() => {
    let current = true;
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local" || !changes.gasTankSeedId) return;
      current = false;
      setSelected(changes.gasTankSeedId.newValue ?? null);
    };
    chrome.storage.onChanged.addListener(changed);
    void chrome.storage.local.get("gasTankSeedId").then(result => {
      if (current) setSelected(result.gasTankSeedId ?? null);
    }).catch(() => { if (current) setFailure("Couldn’t load Gas Tank. Reopen the wallet."); });
    return () => { current = false; chrome.storage.onChanged.removeListener(changed); };
  }, []);
  async function choose(seedGroupId?: string) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setFailure("");
    try {
      const result = await chrome.runtime.sendMessage({ type: "gasTankSelection",
        action: seedGroupId ? "select" : "create", seedGroupId });
      if (!result?.success) throw Error(result?.error || "Couldn’t set up Gas Tank. Try again.");
      if (seedGroupId) setSelected(result.id);
      return result.id as string;
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : "Couldn’t set up Gas Tank. Try again.");
    } finally { busy.current = false; setSaving(false); }
  }
  return { groups, active: tankSeedId(groups, selected), loading: isLoading || !!error || selected === undefined,
    error: error || failure, saving, choose };
}

export function TankSeeds({ seeds, onPick }: {
  seeds: ReturnType<typeof useTankSeeds>; onPick?: (id: string) => void;
}) {
  const { groups, active, saving, error, loading } = seeds;
  return <Stack spacing={4}>
    {!loading && (onPick || !groups.length) && <Text color="fg.secondary" fontSize="sm">
      {onPick ? "Your gas tank is derived from your seed phrase."
        : "WalletChan will create a seed phrase when you first top up. You can also import or create one manually."}
    </Text>}
    {!loading && !!groups.length && <Stack spacing={2}>
      {!onPick && <Text fontWeight="medium" fontSize="sm">Active Gas Tank</Text>}
      {groups.map(group => {
        const checked = !onPick && active === group.id;
        return <Button key={group.id} variant="unstyled" h="auto" py={3} px={3}
          display="flex" gap={3} whiteSpace="normal" textAlign="left" borderWidth="1px" borderRadius="xl"
          bg={checked ? "color-mix(in srgb, var(--chakra-colors-accent-highlight) 9%, transparent)" : "surface.raised"}
          borderColor={checked ? "accent.highlight" : "border.default"}
          _hover={{borderColor:"accent.highlight"}} isDisabled={saving}
          aria-pressed={onPick ? undefined : checked}
          onClick={() => onPick ? onPick(group.id) : !checked && void seeds.choose(group.id)}>
          <Flex align="center" justify="center" color="accent.highlight" flexShrink={0}><Fuel /></Flex>
          <Box flex={1} minW={0}>
            <Text fontWeight="semibold" fontSize="sm" overflowWrap="anywhere">{group.name}</Text>
            <Text mt={0.5} color="fg.secondary" fontWeight="normal" fontSize="xs">
              {group.accountCount} {group.accountCount === 1 ? "account" : "accounts"}
            </Text>
          </Box>
          {onPick ? <ChevronRightIcon boxSize={5} color="fg.secondary" /> :
            checked && <CheckIcon color="accent.highlight" boxSize={3.5} />}
        </Button>;
      })}
    </Stack>}
    {!loading && !onPick && !!groups.length && <Text mt={2} color="fg.secondary" fontSize="sm">
      Each seed phrase has its own balance and activity. Switching won’t move your funds.
    </Text>}
    {error && <Text role="alert" color="status.error.emphasis" fontSize="sm">{error}</Text>}
  </Stack>;
}

export function GasTankSettings({ onBack }: { onBack: () => void }) {
  const seeds = useTankSeeds();
  return <SettingsScreenFrame title="Gas Tank" onBack={onBack}><TankSeeds seeds={seeds}/></SettingsScreenFrame>;
}
