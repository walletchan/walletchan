import { useEffect, useState } from "react";
import { Flex, Switch, Text, VStack } from "@chakra-ui/react";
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
        <ListItemTitle>Allow EIP-7702</ListItemTitle>
        <ListItemActions>
          <Switch
            aria-label="Allow EIP-7702 on all networks"
            isChecked={enabled}
            isDisabled={saving}
            onChange={(event) => void change(event.target.checked)}
          />
        </ListItemActions>
      </Flex>
      <ListItemDescription>
        Smart account features on all networks.
        <br />
        Turning off does not revoke existing delegation.
      </ListItemDescription>
      {error && <VStack align="start" mt={1}><Text role="alert" fontSize="xs" color="status.error.fg">{error}</Text></VStack>}
    </ListItemContent>
  </ListItem>;
}
