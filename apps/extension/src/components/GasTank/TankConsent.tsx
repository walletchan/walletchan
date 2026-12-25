import { useEffect, useRef, useState } from "react";
import { Box, Button, Drawer, DrawerBody, DrawerContent, DrawerFooter, DrawerHeader, DrawerOverlay, HStack, Stack, Text } from "@chakra-ui/react";
import { tankKey } from "@/chrome/gasTank/registry";
import type { Account } from "@/chrome/types";
import { truncateAddress } from "@/lib/addressUtils";
import { AccountAvatar } from "../AccountIdentity";
import { TankEditor } from "./TankEditor";
import { TankList } from "./TankSwitcher";
import { useTankSeeds } from "./useTankSeeds";

export type ConsentSender = { accountId: string; address: string; scope: string };
type Props = { target?: { id: string; version: string | null }; sender: ConsentSender; cancel: () => void; proceed: () => void };

export function TankConsent({ target, sender, cancel, proceed }: Props) {
  const seeds = useTankSeeds();
  const [accounts, setAccounts] = useState<Account[]>();
  const [id, pick] = useState<string>();
  const [adding, add] = useState(false);
  const [version, setVersion] = useState<string | null>();
  const initial = useRef(true);
  const drawer = useRef<HTMLDivElement>(null);
  const saved = seeds.registry?.grants?.[sender.address];
  const grant = saved?.revision && seeds.tanks.some(t => tankKey(t) === tankKey(saved)) ? saved : undefined;
  useEffect(() => {
    if (seeds.loading || !seeds.registry || !initial.current) return;
    initial.current = false;
    if (grant && !target) return proceed();
    setVersion(target ? target.version : seeds.registry.permissionVersion ?? null);
    void chrome.runtime.sendMessage({type: "getAccounts"}).then(result => setAccounts(Array.isArray(result) ? result : []))
      .catch(() => setAccounts([]));
  }, [seeds.loading, seeds.registry, grant, proceed, target]);

  const account = accounts?.find(a => a.id === sender.accountId && a.address.toLowerCase() === sender.address);
  const selected = !target && seeds.tanks.length === 1 ? seeds.tanks[0] : seeds.tanks.find(t => tankKey(t) === (target?.id ?? id));
  const previous = target && grant && seeds.tanks.find(t => tankKey(t) === tankKey(grant));
  const error = seeds.error || (accounts && !account ? "Account unavailable. Reopen this request."
    : version !== undefined && version !== (seeds.registry?.permissionVersion ?? null)
      ? target ? "Access changed. Close and try again." : "Access changed. Reopen the fee picker." : undefined);
  const close = () => {
    if (seeds.saving) return;
    if (adding) { seeds.clearError(); add(false); } else cancel();
  };
  async function allow() {
    if (!selected || !account || error || seeds.saving) return;
    const {group, index} = selected;
    const result = await seeds.update({action:"permissions", version,
      changes:[{accountId:account.id, address:sender.address, tank:{group,index}}]});
    if (result) proceed();
  }
  if (version === undefined && !error) return null;
  return <Drawer isOpen placement="bottom" onClose={close}>
    <DrawerOverlay/>
    <DrawerContent ref={drawer} maxW="480px" mx="auto" bg="surface.raised" maxH={adding ? "100%" : "88%"}
      h={adding ? "100%" : undefined} borderTopRadius={adding ? 0 : "xl"}>
      {adding ? <TankEditor seeds={seeds} back={close}/> : <>
        <DrawerHeader px={4} pb={2} fontSize="lg">{target ? previous ? "Move account?" : "Add to Gas Tank?" : "Allow Gas Tank?"}</DrawerHeader>
        <DrawerBody px={4}>
          <Stack spacing={3}>
            {account && <HStack>
              <AccountAvatar account={account} ensAvatar={null} size={32}/>
              <Box minW={0}>
                <Text fontWeight="semibold" fontSize="sm" isTruncated>{account.displayName || truncateAddress(account.address)}</Text>
                {account.displayName && <Text fontSize="xs" color="fg.secondary">{truncateAddress(account.address)}</Text>}
              </Box>
            </HStack>}
            {target ? selected && <Text fontSize="sm" overflowWrap="anywhere">
              {previous ? <>Moving from <b>{previous.name}</b> to <b>{selected.name}</b> may link both groups onchain. </> : null}
              This account can use <b>{selected.name}</b> for gas.
            </Text> : <Text fontSize="sm">Using the same Gas Tank across accounts may link their addresses on the blockchain.</Text>}
            {!target && !!seeds.tanks.length && <Box borderWidth="1px" borderRadius="xl" overflow="hidden">
              <TankList seeds={seeds} accountId={sender.accountId} edit={() => add(true)}
                choice={{drawer, accounts:accounts ?? [], id:selected && tankKey(selected), pick}}/>
            </Box>}
            {!seeds.loading && !seeds.tanks.length && <Text fontSize="sm">Top up a Gas Tank from Home first.</Text>}
            {error && <Text role="alert" fontSize="sm" color="status.error.emphasis">{error}</Text>}
          </Stack>
        </DrawerBody>
        <DrawerFooter gap={3} px={4}>
          <Button flex={1} variant="secondary" onClick={close} isDisabled={seeds.saving}>Cancel</Button>
          <Button flex={1} variant="brand" onClick={allow} isLoading={seeds.saving} isDisabled={!account || !selected || !!error}>{previous ? "Move and allow" : "Allow"}</Button>
        </DrawerFooter>
      </>}
    </DrawerContent>
  </Drawer>;
}
