import { useState } from "react";
import {
  Box,
  Button,
  FormControl,
  FormLabel,
  HStack,
  IconButton,
  Input,
  Text,
  VStack,
} from "@chakra-ui/react";
import { CloseIcon } from "@chakra-ui/icons";
import { saveBundle, updateBundles, type Bundle } from "@/chrome/portfolio/bundles";
import type { Account } from "@/chrome/types";
import DappConnectionAccountSelector from "@/components/DappConnectionAccountSelector";

interface Props {
  bundle?: Bundle;
  bundles: Bundle[];
  accounts: Account[];
  onDone: (id?: string) => void;
}

export function BundleEditor({ bundle, bundles, accounts, onDone }: Props) {
  const [name, setName] = useState(() => {
    if (bundle) return bundle.name;
    const names = new Set(bundles.map(item => item.name.toLowerCase()));
    let n = bundles.length + 1;
    while (names.has(`bundle #${n}`)) n++;
    return `Bundle #${n}`;
  });
  const [members, setMembers] = useState(bundle?.addresses ?? []);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const walletAddresses = new Set(accounts.map((a) => a.address.toLowerCase()));
  const external = members.filter((address) => !walletAddresses.has(address));
  const included = new Set(members);
  const selected = accounts.filter((a) => included.has(a.address.toLowerCase()));

  async function submit(remove: boolean) {
    if (busy || (!remove && (!members.length || !name.trim()))) return;
    setBusy(true);
    try {
      if (remove && bundle) {
        await updateBundles((items) => items.filter((b) => b.id !== bundle.id));
        onDone();
      } else {
        const id = bundle?.id ?? crypto.randomUUID();
        await saveBundle(id, name, members, !bundle);
        onDone(id);
      }
    } catch {
      setError("Couldn’t update this bundle. Try again.");
      setBusy(false);
    }
  }

  return (
    <VStack
      as="form"
      align="stretch"
      spacing={4}
      onSubmit={(e) => {
        e.preventDefault();
        if (!deleting) void submit(false);
      }}
    >
      <FormControl>
        <FormLabel>Bundle name</FormLabel>
        <Input
          autoFocus={!!bundle}
          placeholder="My portfolio"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </FormControl>
      <FormControl>
        <FormLabel>Wallet accounts</FormLabel>
        {accounts.length > 0 && (
          <Box mb={3}>
            <DappConnectionAccountSelector
              bundle={bundle ? "edit" : "new"}
              accounts={accounts}
              selected={selected}
              onSave={(ids) => {
                const chosen = new Set(ids);
                setMembers([
                  ...external,
                  ...accounts.filter((a) => chosen.has(a.id)).map((a) => a.address.toLowerCase()),
                ]);
              }}
            />
          </Box>
        )}
        {external.map((a) => (
          <HStack key={a} py={1}>
            <Box flex={1} minW={0}>
              <Text fontSize="xs" overflowWrap="anywhere">
                {a}
              </Text>
            </Box>
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`Remove ${a}`}
              icon={<CloseIcon />}
              onClick={() => setMembers(members.filter((value) => value !== a))}
            />
          </HStack>
        ))}
      </FormControl>
      {bundle && [...members].sort().join() !== bundle.addresses.join() && (
        <Text fontSize="sm">Changing addresses starts a new chart history.</Text>
      )}
      {error && <Text role="alert">{error}</Text>}
      {deleting ? (
        <>
          <Text>Delete this bundle and its chart history?</Text>
          <HStack>
            <Button flex={1} variant="outline" type="button" onClick={() => setDeleting(false)}>
              Keep
            </Button>
            <Button
              variant="danger"
              flex={1}
              type="button"
              isLoading={busy}
              onClick={() => void submit(true)}
            >
              Delete
            </Button>
          </HStack>
        </>
      ) : (
        <>
          <Button
            variant="brand"
            type="submit"
            isLoading={busy}
            isDisabled={!name.trim() || !members.length}
          >
            {bundle ? "Save changes" : "Create bundle"}
          </Button>
          {bundle && (
            <Button variant="danger" type="button" onClick={() => setDeleting(true)}>
              Delete bundle
            </Button>
          )}
        </>
      )}
    </VStack>
  );
}
