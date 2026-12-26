import { VStack } from "@chakra-ui/react";
import { ListSurface } from "@/components/ui";
import { SettingsScreenFrame } from "./SettingsScreenFrame";
import { LEAF_ENTRIES, renderLeafRow, type RowContext } from "./settingsRegistry";

interface Props {
  onBack: () => void;
  ctx: RowContext;
}

function SecuritySettings({ onBack, ctx }: Props) {
  const entries = LEAF_ENTRIES.filter((entry) => entry.group === "security");
  return (
    <SettingsScreenFrame title="Security" onBack={onBack}>
      <VStack align="stretch" spacing={4}>
        <ListSurface aria-label="Security settings">
          {entries.map((entry) => renderLeafRow(entry.id, ctx))}
        </ListSurface>
      </VStack>
    </SettingsScreenFrame>
  );
}

export default SecuritySettings;
