import {
  Button,
  Divider,
  FormControl,
  FormLabel,
  HStack,
  Input,
  InputGroup,
  InputRightElement,
  IconButton,
  Badge,
  Text,
  VStack,
  Tooltip,
  Box,
} from "@chakra-ui/react";
import { InfoOutlineIcon, ViewIcon, ViewOffIcon } from "@chakra-ui/icons";
import { useState, type RefObject } from "react";
import { local } from "@/chrome/rescue/policy";
import type { Account } from "@/chrome/types";
import AccountSwitcher from "../AccountSwitcher";
import { ListSurface } from "../ui";
import { useNetworks } from "@/contexts/NetworksContext";
import { getVisibleChains } from "@/lib/chains";

function CompromisedNotice({ importing = false }: { importing?: boolean }) {
  return (
    <Text fontSize="sm" color="status.warning.emphasis">
      {importing
        ? "This account will be saved in your encrypted vault and marked as "
        : "This address will be marked as "}
      <Box as="span" whiteSpace="nowrap">
        compromised.
        <Tooltip
          label="Another account pays gas. Private submission is the default where available."
          fontSize="xs"
          placement="top"
          hasArrow
        >
          <Box
            as="button"
            type="button"
            aria-label="How transactions will be sent"
            display="inline-flex"
            verticalAlign="middle"
            alignItems="center"
            justifyContent="center"
            boxSize="24px"
            borderRadius="sm"
            _focusVisible={{ boxShadow: "outline" }}
          >
            <InfoOutlineIcon boxSize="14px" aria-hidden />
          </Box>
        </Tooltip>
      </Box>
    </Text>
  );
}

export function SourceAccount({
  source,
  accounts,
  chooseSource,
  busy,
}: {
  source?: Account;
  accounts: Account[];
  chooseSource: (id: string) => void;
  busy: boolean;
}) {
  const { networksInfo } = useNetworks();
  const candidates = accounts.filter(local);
  const startImport = () => chooseSource("import");
  return (
    <VStack align="stretch" spacing={3}>
      <HStack flexWrap="wrap">
        <Text fontSize="sm" color="fg.secondary" fontWeight="600">
          Rescue from
        </Text>
        {source?.compromised && (
          <Badge variant="warning" rounded="full" textTransform="none" fontSize="xs">
            Compromised
          </Badge>
        )}
      </HStack>
      {candidates.length > 0 && (
        <ListSurface as="div">
          <AccountSwitcher
            selectionOnly
            accounts={candidates}
            activeAccount={source ?? null}
            explorerChains={getVisibleChains(networksInfo)}
            disabled={busy}
            onAddAccount={source ? startImport : undefined}
            addAccountLabel="Import private key"
            onAccountSelect={(account) => {
              if (account.id !== source?.id) chooseSource(account.id);
            }}
          />
        </ListSurface>
      )}
      {source && !source.compromised && <CompromisedNotice />}
      {!source && candidates.length > 0 && (
        <HStack spacing={3} color="fg.secondary">
          <Divider borderColor="border.subtle" />
          <Text fontSize="sm">or</Text>
          <Divider borderColor="border.subtle" />
        </HStack>
      )}
      {!source && (
        <Button
          alignSelf="center"
          variant="ghost"
          size="sm"
          color="accent.secondary"
          isDisabled={busy}
          onClick={startImport}
        >
          Import private key
        </Button>
      )}
    </VStack>
  );
}

export function ImportKey({
  secret,
  setHasKey,
}: {
  secret: RefObject<HTMLInputElement>;
  setHasKey: (present: boolean) => void;
}) {
  const [showKey, setShowKey] = useState(false);
  return (
    <VStack spacing={4} align="stretch">
      <FormControl>
        <FormLabel>Compromised private key</FormLabel>
        <InputGroup>
          <Input
            ref={secret}
            onChange={(e) => setHasKey(e.currentTarget.value.trim().length > 0)}
            autoComplete="off"
            type={showKey ? "text" : "password"}
            spellCheck={false}
            placeholder="0x…"
            pr={12}
          />
          <InputRightElement h="full" w="44px">
            <IconButton
              variant="ghost"
              aria-label={showKey ? "Hide key" : "Show key"}
              icon={showKey ? <ViewOffIcon /> : <ViewIcon />}
              onClick={() => setShowKey(!showKey)}
            />
          </InputRightElement>
        </InputGroup>
      </FormControl>
      <CompromisedNotice importing />
    </VStack>
  );
}
