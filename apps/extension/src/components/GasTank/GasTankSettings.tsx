import { useState } from "react";
import { Button, Box, Stack, Text } from "@chakra-ui/react";
import type { Account } from "@/chrome/types";
import { tankKey, type NamedTank } from "@/chrome/gasTank/registry";
import { SettingsScreenFrame, SettingsViewport } from "../Settings/SettingsScreenFrame";
import { uniqueSigners } from "./members";
import { AccountsRow, TankAccounts } from "./TankAccounts";
import { useTankSeeds } from "./useTankSeeds";
import { TankRecovery } from "./TankRecovery";
import { TankEditor } from "./TankEditor";
import { TankList } from "./TankSwitcher";

export function GasTankSettings({ onBack, accounts }: { onBack: () => void; accounts: Account[] }) {
  const seeds = useTankSeeds();
  const [editor, edit] = useState<{tank?: NamedTank}>();
  const [managing, manage] = useState<NamedTank>();
  const [recovering, recover] = useState(false);
  const back = () => { recover(false); seeds.clearError(); manage(undefined); edit(undefined); };
  const current = seeds.tanks.find(t => tankKey(t) === seeds.active);
  if (recovering) return <SettingsViewport><TankRecovery seeds={seeds} back={back}/></SettingsViewport>;
  if (editor) return <SettingsViewport><TankEditor tank={editor.tank} seeds={seeds} back={back}/></SettingsViewport>;
  if (managing) return <SettingsViewport><TankAccounts tank={managing} seeds={seeds} accounts={accounts} back={back}/></SettingsViewport>;
  return <SettingsScreenFrame title="Gas Tank" onBack={onBack}>
    <Stack spacing={4}>
      {current ? <>
        <Box borderWidth="1px" borderRadius="xl" overflow="hidden">
          <TankList seeds={seeds} accountId={uniqueSigners(accounts)[0]?.id} edit={tank => edit({tank})}/>
        </Box>
        <Box bg="surface.raised" borderWidth="1px" borderRadius="xl" overflow="hidden">
          <AccountsRow seeds={seeds} accounts={accounts} tank={current} open={() => manage(current)}/>
        </Box>
        <Button variant="secondary" onClick={() => recover(true)}>Recover Gas Tanks</Button>
      </> : !seeds.loading && <Text color="fg.secondary" fontSize="sm">
        WalletChan will create a seed phrase when you first top up. You can also import or create one manually.
      </Text>}
      {seeds.error && <Text role="alert" color="status.error.emphasis">{seeds.error}</Text>}
    </Stack>
  </SettingsScreenFrame>;
}
