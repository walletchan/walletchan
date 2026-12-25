import { type RefObject, useEffect, useState } from "react";
import { AddIcon, CheckIcon, ChevronDownIcon, EditIcon } from "@chakra-ui/icons";
import { Box, Button, Flex, IconButton, Popover, PopoverContent, PopoverTrigger, Portal, Text } from "@chakra-ui/react";
import { tankKey, type NamedTank } from "@/chrome/gasTank/registry";
import { formatUsd } from "@/lib/currencyFormatUtils";
import type { TankState } from "./useTankSeeds";
import type { Account } from "@/chrome/types";
import { ConnectedAccountAvatars } from "../DappConnectionAccountSelector";
import { useBundleOwner } from "../Portfolio/Bundle/BundleOwner";
import { members } from "./members";
import { Fuel } from "./Fuel";

type Props = { seeds: TankState; accountId: string; edit: (tank?: NamedTank) => void; display?: string };

function MemberList({ accounts }: { accounts: Account[] }) {
  const { ownerIdentity } = useBundleOwner(accounts);
  return <Box px={3} maxH="min(260px, 40vh)" overflowY="auto" overscrollBehavior="contain">
    {accounts.map(account => (
      <Flex key={account.address} align="center" gap={2} minH="52px"
        _notFirst={{ borderTopWidth: "1px", borderColor: "border.subtle" }}>
        {ownerIdentity(account.address)}
      </Flex>
    ))}
  </Box>;
}

function MemberStack({ accounts, drawer }: { accounts: Account[]; drawer: RefObject<HTMLDivElement> }) {
  if (!accounts.length) return null;
  return <Popover trigger="hover" placement="top" openDelay={160} closeDelay={160} gutter={6}
    isLazy preventOverflow modifiers={[{name:"preventOverflow", options:{padding:8}}]}>
    <PopoverTrigger>
      <Box as="span" display="flex" flexShrink={0} aria-label={`${accounts.length} linked accounts`}>
        <ConnectedAccountAvatars compact limit={2} selected={accounts} getEnsAvatar={() => null}/>
      </Box>
    </PopoverTrigger>
    <Portal containerRef={drawer}>
      <PopoverContent w="216px" maxW="calc(100vw - 16px)" bg="surface.raised" color="fg.primary"
        borderColor="border.default" borderRadius="xl" boxShadow="xl" overflow="hidden"
        onClick={event => event.stopPropagation()}>
        <MemberList accounts={accounts}/>
      </PopoverContent>
    </Portal>
  </Popover>;
}

type Choice = { drawer: RefObject<HTMLDivElement>; accounts: Account[]; id?: string; pick: (id: string) => void };
export function TankList({ seeds, accountId, edit, display, close, choice }: Props & { close?: () => void; choice?: Choice }) {
  const [balances, setBalances] = useState<Record<string, string>>({});
  const ids = JSON.stringify(seeds.tanks.map(tankKey).filter(id => !display || id !== seeds.active));
  useEffect(() => {
    let current = true;
    // Only read other balances while the list is visible. Keep addresses out of shared RPC batches.
    void (async () => {
      for (const tankId of JSON.parse(ids) as string[]) {
        if (!current || !accountId) return;
        const result = await chrome.runtime.sendMessage({ type: "getGasTankBalance", accountId, tankId }).catch(() => null);
        if (!current) return;
        const amount = result?.success && /^\d+$/.test(result.balance) ? Number(result.balance) / 1e6 : null;
        setBalances(old => ({...old, [tankId]: amount === null ? "—" : formatUsd(amount < 0.01 ? 0 : amount)}));
      }
    })();
    return () => { current = false; };
  }, [ids, accountId]);
  return <Box bg="surface.raised" borderRadius="xl" overflow="hidden">
    <Box maxH={close ? "48vh" : undefined} overflowY="auto">
      {seeds.tanks.map(tank => {
        const id = tankKey(tank);
        const selected = id === (choice ? choice.id : seeds.active);
        return <Flex key={id} align="center" role="group" pr={1} _hover={{bg:"surface.raisedHover"}}
          sx={{"@media (hover:hover)": {"& .edit":{opacity:0}, "&:hover .edit, &:focus-within .edit":{opacity:1}}}}>
          <Button variant="unstyled" display="flex" flex={1} minW={0} gap={2} px={3} py={3}
            h="auto" textAlign="left" aria-pressed={selected} isDisabled={seeds.saving}
            onClick={async () => { if (choice) return choice.pick(id); if (selected || await seeds.choose(tank.group,tank.index)) close?.(); }}>
            <Flex color={selected ? "accent.highlight" : "fg.secondary"}><Fuel size="17px" /></Flex>
            <Box minW={0} flex={1}>
              <Text fontSize="sm" isTruncated title={tank.name}>{tank.name}</Text>
              {seeds.groups.length > 1 && <Text color="fg.secondary" fontWeight="normal" fontSize="xs" isTruncated>
                {seeds.groups.find(g => g.id === tank.group)?.name}</Text>}
            </Box>
            {choice && <MemberStack drawer={choice.drawer} accounts={members(choice.accounts, tank, seeds.registry)}/>}
            <Text fontSize="sm" color="fg.secondary" fontWeight="medium">{(selected && display) || balances[id] || (accountId ? "…" : "—")}</Text>
            <Box w="14px">{selected && <CheckIcon color="accent.highlight" boxSize={3}/>}</Box>
          </Button>
          {!choice && <IconButton aria-label={"Rename "+tank.name} isDisabled={seeds.saving} className="edit" size="sm" variant="ghost"
            icon={<EditIcon/>} onClick={() => { close?.(); edit(tank); }}/>}
        </Flex>;
      })}
    </Box>
    <Button variant="ghost" borderTopWidth="1px" borderRadius={0} w="full" h="44px" fontSize="sm"
      justifyContent="flex-start" leftIcon={<AddIcon boxSize={3}/>} color="accent.highlight"
      isDisabled={seeds.saving} onClick={() => { close?.(); edit(); }}>Add Gas Tank</Button>
  </Box>;
}

export function TankSwitcher({dialog, ...props}: Props & {dialog: RefObject<HTMLDivElement>}) {
  const active = props.seeds.tanks.find(t => tankKey(t) === props.seeds.active);
  if (!active) return <>Gas Tank</>;
  return <Popover placement="bottom" isLazy gutter={4} modifiers={[{name:"preventOverflow",options:{padding:8}}]}>
    {({onClose}) => <>
      <PopoverTrigger>
        <Button variant="unstyled" display="flex" maxW="full" gap={1} alignItems="center" fontSize="inherit"
          fontWeight="inherit" title={active.name} aria-label={"Switch Gas Tank, "+active.name}>
          <Text as="span" isTruncated>{active.name}</Text><ChevronDownIcon flexShrink={0} boxSize={5} />
        </Button>
      </PopoverTrigger>
      <Portal containerRef={dialog}>
        <PopoverContent w="min(310px, calc(100vw - 24px))" borderRadius="xl" bg="surface.raised" boxShadow="xl"
          borderColor="border.default" overflow="hidden" onKeyDown={event => {
            if (event.key === "Escape") { event.stopPropagation(); onClose(); }
          }}>
          <TankList {...props} close={onClose}/>
        </PopoverContent>
      </Portal>
    </>}
  </Popover>;
}
