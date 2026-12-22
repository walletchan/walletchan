import { useState } from "react";
import { Box, Checkbox, Grid, Text } from "@chakra-ui/react";
import type { Account } from "@/chrome/types";
import { usePayerBalances } from "@/hooks/usePayerBalances";
import { DecisionAccountSelector, PayerBalance } from "../RequestConfirmation/DecisionAccountSelector";
import { ListSurface } from "../ui";

export interface PayerPickerProps {
  compact?: boolean;
  showBalances?: boolean;
  payers: Account[];
  payer?: Account;
  chainId: number;
  onSelect: (id: string) => void;
  remember: boolean;
  onRemember: (value: boolean) => void;
  defaultId?: string;
  disabled?: boolean;
}

export function PayerPicker({
  payers,
  payer,
  chainId,
  onSelect,
  remember,
  onRemember,
  defaultId,
  disabled,
  compact = false,
  showBalances = false,
}: PayerPickerProps) {
  const [open, setOpen] = useState(false);
  const balances = usePayerBalances(payers, showBalances && open ? chainId : undefined);
  const showDefault = payer && payer.id !== defaultId;
  const fields = (
    <Grid
      templateColumns="1fr fit-content(65%)"
      columnGap={2}
      alignItems="center"
      pl={compact ? 2 : 3}
      pr={compact ? 0 : 3}
      pt={compact ? 0 : 2}
      pb={compact || showDefault ? 0 : 2}
    >
      <Text fontSize={compact ? "xs" : "sm"} color={compact ? "fg.secondary" : undefined} fontWeight="600">
        Gas payer
      </Text>
      <Box minW={0} maxW="230px" sx={{ "> button": { maxWidth: "100%" } }}>
        <DecisionAccountSelector
          placement={compact ? "top-end" : "bottom-end"}
          accounts={payers}
          selectedAccount={payer ?? null}
          label="Choose gas payer"
          chainId={chainId}
          disabled={disabled}
          onSelect={onSelect}
          onOpenChange={showBalances ? setOpen : undefined}
          renderBadge={showBalances ? (account) => <PayerBalance balance={balances[account.id]} /> : undefined}
          showSingleAccountMenu
        />
      </Box>
      {showDefault && (
        <Checkbox
          gridColumn="2"
          justifyContent="center"
          minH="36px"
          pb={compact ? 0 : 2}
          variant="commitment"
          isChecked={remember}
          isDisabled={disabled}
          onChange={(e) => onRemember(e.target.checked)}
        >
          <Text fontSize="sm">Use as default</Text>
        </Checkbox>
      )}
    </Grid>
  );
  return compact ? fields : <ListSurface as="div">{fields}</ListSurface>;
}
