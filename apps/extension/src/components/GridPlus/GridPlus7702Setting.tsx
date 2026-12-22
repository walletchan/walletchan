import { useEffect, useState } from "react";
import { InfoOutlineIcon } from "@chakra-ui/icons";
import { Box, Flex, Switch, Text, Tooltip, VStack } from "@chakra-ui/react";
import type { GridPlusAccount } from "@/chrome/types";
import { ListItem, ListItemContent, ListItemTitle, ListItemDescription, ListItemActions } from "@/components/ui";

export default function GridPlus7702Setting({ account, onUpdated }: {
  account: GridPlusAccount;
  onUpdated: () => void | Promise<unknown>;
}) {
  const [enabled, setEnabled] = useState(account.eip7702Disabled !== true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setEnabled(account.eip7702Disabled !== true); }, [account.id, account.eip7702Disabled]);
  const change = async (next: boolean) => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await chrome.runtime.sendMessage({ type: "gridPlusSet7702Enabled", accountId: account.id, enabled: next });
      if (!result?.success) throw new Error(result?.error || "Could not update EIP-7702 setting.");
      setEnabled(next);
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update EIP-7702 setting.");
    } finally { setSaving(false); }
  };
  return <ListItem>
    <ListItemContent>
      <Flex as="span" align="center" justify="space-between" gap={3}>
        <Flex as="span" align="center" gap={1}>
          <ListItemTitle>Allow EIP-7702</ListItemTitle>
          <Tooltip label="New authorizations require firmware 0.18.9 or later." placement="top" hasArrow fontSize="xs" maxW="232px" px={3} py={2}>
            <Box as="button" type="button" aria-label="EIP-7702 firmware requirements"
              display="inline-flex" alignItems="center" justifyContent="center" boxSize="24px"
              color="fg.muted" _hover={{ color: "fg.primary" }} _focusVisible={{ boxShadow: "outline" }} borderRadius="sm">
              <InfoOutlineIcon boxSize="14px" />
            </Box>
          </Tooltip>
        </Flex>
        <ListItemActions>
          <Switch
            aria-label="Allow EIP-7702 on all networks"
            isChecked={enabled}
            isReadOnly={saving}
            aria-busy={saving}
            onChange={(event) => void change(event.target.checked)}
          />
        </ListItemActions>
      </Flex>
      <ListItemDescription>
        Applies to all networks. Turning this off keeps existing delegations active. Revoke them on each network.
      </ListItemDescription>
      {error && <VStack align="start" mt={1}><Text role="alert" fontSize="xs" color="status.error.fg">{error}</Text></VStack>}
    </ListItemContent>
  </ListItem>;
}
