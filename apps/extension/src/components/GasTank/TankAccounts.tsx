import { useMemo, useRef, useState } from "react";
import { Button, IconButton, Stack, Text } from "@chakra-ui/react";
import { ExternalLinkIcon } from "@chakra-ui/icons";
import { sameTank, type NamedTank } from "@/chrome/gasTank/registry";
import type { Account } from "@/chrome/types";
import { useAccountIdentityLabels } from "@/hooks/useAccountIdentityLabels";
import { useVisibleIdentityAddresses } from "@/hooks/useVisibleIdentityAddresses";
import { useSeedGroupMap } from "@/hooks/useSeedGroupMap";
import { AccountPickerRow } from "../AccountPickerRow";
import { ConnectedAccountAvatars } from "../DappConnectionAccountSelector";
import { getDefaultAccountExplorerUrl } from "../accountExplorerUtils";
import { getWalletTypeLabel } from "../accountIdentityLabels";
import { CopyButton } from "../CopyButton";
import { FullScreenPicker, ListSurface, StickyActionBar } from "../ui";
import { Row } from "./TankOverview";
import { members, membershipChanges, uniqueSigners } from "./members";
import type { TankState } from "./useTankSeeds";

type Props = { seeds: TankState; tank: NamedTank; accounts: Account[] };

export function AccountsRow({ seeds, tank, accounts, open }: Props & { open: () => void }) {
  const selected = useMemo(() => members(accounts, tank, seeds.registry), [accounts, tank, seeds.registry]);
  const { getEnsAvatar } = useAccountIdentityLabels(selected, undefined, { resolveAddresses: [] });
  return <Row title="Accounts" showChevron click={open} end={selected.length
    ? <ConnectedAccountAvatars selected={selected} getEnsAvatar={getEnsAvatar} compact />
    : <Text color="fg.secondary">Choose</Text>} />;
}

export function TankAccounts({ seeds, tank, accounts, back }: Props & { back: () => void }) {
  const [initial] = useState(() => seeds.registry!);
  const [draft, setDraft] = useState(() => members(accounts, tank, initial).map(a => a.address.toLowerCase()));
  const [confirm, setConfirm] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const visible = useVisibleIdentityAddresses(ref, true);
  const signers = useMemo(() => uniqueSigners(accounts), [accounts]);
  const labels = useAccountIdentityLabels(signers, undefined, { resolveAddresses: visible });
  const groups = useSeedGroupMap(signers);
  const changes = membershipChanges(signers, tank, initial, draft);
  const moves = changes.filter(c => c.tank && initial.grants?.[c.address]);
  const stale = initial.permissionVersion !== seeds.registry?.permissionVersion;
  async function save() {
    if (moves.length && !confirm) return setConfirm(true);
    if (await seeds.update({ action: "permissions", version: initial.permissionVersion ?? null, changes })) back();
  }
  const cancel = () => { if (!seeds.saving) { if (confirm) setConfirm(false); else back(); } };
  return <FullScreenPicker ref={ref} title={`Accounts · ${tank.name}`} onBack={cancel} backLabel="Go back"
    footer={<StickyActionBar notice={<Stack spacing={1}>
      {stale ? <Text role="alert" color="status.error.emphasis" fontSize="sm">Access changed. Go back and reopen Accounts.</Text>
        : seeds.error ? <Text role="alert" color="status.error.emphasis" fontSize="sm">{seeds.error}</Text>
        : <Text color="fg.secondary" fontSize="sm">{confirm
          ? `Moving ${moves.length === 1 ? "this account" : "these accounts"} may link both groups onchain.`
          : "Sharing a Gas Tank may link these addresses onchain."}</Text>}
    </Stack>}
    secondaryAction={confirm && <Button variant="secondary" onClick={cancel}>Cancel</Button>}
    primaryAction={<Button variant="brand" isLoading={seeds.saving} isDisabled={!changes.length || stale}
      onClick={save}>{confirm ? "Move and save" : "Save"}</Button>} />}>
    <Stack spacing={3}>
      <Text color="fg.secondary" fontSize="sm">Choose accounts that can use this gas tank</Text>
      <ListSurface>
        {signers.map(account => {
          const address = account.address.toLowerCase();
          const grant = initial.grants?.[address];
          const other = grant && !sameTank(tank, grant) && seeds.tanks.find(t => sameTank(t, grant));
          return <AccountPickerRow key={address} account={account} multiple
            displayName={labels.getDisplayName(account)} ensAvatar={labels.getEnsAvatar(account)}
            secondaryIdentity={labels.getSecondaryIdentity(account)} walletTypeLabel={getWalletTypeLabel(account, groups)}
            statusLabel={other ? "Uses " + other.name : undefined}
            isSelected={draft.includes(address)} isDisabled={seeds.saving || stale || confirm}
            onSelect={() => setDraft(list => list.includes(address) ? list.filter(a => a !== address) : [...list, address])}
            actions={<><CopyButton value={account.address} />
              <IconButton as="a" href={getDefaultAccountExplorerUrl(account.address)} target="_blank"
                rel="noopener noreferrer" aria-label="View address on Etherscan" icon={<ExternalLinkIcon />} size="xs" variant="ghost" /></>} />;
        })}
      </ListSurface>
    </Stack>
  </FullScreenPicker>;
}
