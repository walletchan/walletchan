import { useEffect, useState } from "react";
import { Box, Flex, Spinner, Switch, VStack } from "@chakra-ui/react";
import {
  ListItemTitle,
  ListSurface,
} from "@/components/ui";
import {
  getExplorerEnhancementsEnabled,
  getExplorerLabelsEnabled,
  setExplorerLabelsEnabled,
  setExplorerEnhancementsEnabled,
} from "@/lib/explorerEnhancementPreference";
import { SettingsRow } from "./SettingsRow";
import { SettingsScreenFrame } from "./SettingsScreenFrame";
import { AddressLabelsPreview, DecodedTransactionPreview } from "./ExplorerPreviews";
import { ExplorerIcon } from "./icons";

interface ExplorerEnhancementsSettingsProps {
  onBack: () => void;
}

export function ExplorerEnhancementsSettingsRow({
  onClick,
}: {
  onClick: () => void;
}) {
  return (
    <SettingsRow
      title="Enhance Block Explorers"
      subtitle="Transaction details and address labels"
      icon={<ExplorerIcon boxSize={5} />}
      iconBg="accent.secondary"
      iconColor="accentFg.secondary"
      showChevron
      onClick={onClick}
    />
  );
}

export default function ExplorerEnhancementsSettings({
  onBack,
}: ExplorerEnhancementsSettingsProps) {
  return (
    <SettingsScreenFrame title="Enhance Block Explorers" onBack={onBack}>
      <VStack spacing={4} align="stretch">
        <ExplorerCard
          title="Decoded transactions"
          Preview={DecodedTransactionPreview}
          read={getExplorerEnhancementsEnabled}
          write={setExplorerEnhancementsEnabled}
        />
        <ExplorerCard
          title="Address book labels"
          Preview={AddressLabelsPreview}
          read={getExplorerLabelsEnabled}
          write={setExplorerLabelsEnabled}
        />
      </VStack>
    </SettingsScreenFrame>
  );
}

function ExplorerCard({ title, Preview, read, write }: {
  Preview: typeof DecodedTransactionPreview;
  title: string;
  read: () => Promise<boolean>;
  write: (enabled: boolean) => Promise<void>;
}) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    void read().then((stored) => {
      if (active) setEnabled(stored);
    });
    return () => {
      active = false;
    };
  }, [read]);

  const toggle = async () => {
    if (enabled === null || pending) return;
    const next = !enabled;
    setEnabled(next);
    setPending(true);
    try {
      await write(next);
    } catch {
      setEnabled(enabled);
    } finally {
      setPending(false);
    }
  };

  return (
    <ListSurface as="div">
      <Flex align="center" justify="space-between" gap={2} px={4} py={3}>
        <ListItemTitle>{title}</ListItemTitle>
        {enabled === null ? (
          <Spinner size="sm" />
        ) : (
          <Switch aria-label={title} isChecked={enabled} isDisabled={pending} onChange={() => void toggle()} />
        )}
      </Flex>
      <Box
        aria-hidden="true"
        mx={3}
        mb={3}
        bg="surface.base"
        border="1px solid"
        borderColor="border.default"
        borderRadius="md"
        fontSize="xs"
        color="fg.primary"
        userSelect="none"
      >
        <Preview enabled={enabled === true} />
      </Box>
    </ListSurface>
  );
}
