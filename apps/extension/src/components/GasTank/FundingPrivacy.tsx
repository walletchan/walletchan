import { useState } from "react";
import { Box, Button, Flex, Text } from "@chakra-ui/react";
import { AddIcon, InfoOutlineIcon } from "@chakra-ui/icons";
import { tankKey } from "@/chrome/gasTank/registry";
import { TankConsent } from "./TankConsent";
import type { FundingGroup } from "./members";

export function MemberDot() {
  return <Box as="span" role="img" aria-label="In this Gas Tank" boxSize="7px" flexShrink={0}
    bg="status.success.fg" borderRadius="full"/>;
}

export function FundingPrivacy({ group, address }: {
  group: FundingGroup; address: string;
}) {
  const [prompt, setPrompt] = useState<{version: string | null}>();
  if (group.has(address)) return null;
  const account = group.signer(address);
  const close = () => setPrompt(undefined);
  return <Flex gap={2} align="start">
    <InfoOutlineIcon aria-hidden boxSize={3.5} mt="2px" color="accent.highlight"/>
    <Box>
      <Text fontSize="xs" color="fg.secondary">
        Using this address may link it to accounts in this Gas Tank on the blockchain.
      </Text>
      {account && <Button variant="link" size="xs" color="accent.highlight" mt={1}
        leftIcon={<AddIcon aria-hidden boxSize="10px"/>} iconSpacing={1.5}
        onClick={() => setPrompt({version:group.version})}>Add to Gas Tank</Button>}
      {account && prompt && <TankConsent
        sender={{accountId:account.id, address:address.toLowerCase(), scope:tankKey(group.tank)}}
        target={{id:tankKey(group.tank), version:prompt.version}} cancel={close} proceed={close}/>}
    </Box>
  </Flex>;
}
