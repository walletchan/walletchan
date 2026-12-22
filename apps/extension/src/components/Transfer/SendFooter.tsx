import { WarningTwoIcon } from "@chakra-ui/icons";
import { Box, Button, HStack, Text } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { FromAccountDisplay } from "@/components/FromAccountDisplay";
import { StickyActionBar } from "@/components/ui";

export interface SendFooterContext {
  notice: ReactNode;
  warnRecipient: boolean;
  onCancel: () => void;
}

interface SendFooterProps extends SendFooterContext {
  fromAddress: string;
  chainId: number;
  canSubmit: boolean;
  isBusy: boolean;
  onSubmit: () => void;
  intent?: "send" | "sponsored" | "deploy";
  loadingText?: string;
}

export function SendFooter({
  fromAddress, chainId, notice, warnRecipient, onCancel,
  canSubmit, isBusy, onSubmit, intent = "send", loadingText,
}: SendFooterProps) {
  return (
    <StickyActionBar
      summary={fromAddress && (
        <HStack minW={0} justify="space-between" spacing={3}>
          <Text color="fg.secondary" fontSize="xs" fontWeight="600" flexShrink={0}>
            Signing with
          </Text>
          <Box minW={0}>
            <FromAccountDisplay chainId={chainId} address={fromAddress} />
          </Box>
        </HStack>
      )}
      notice={notice}
      secondaryAction={(
        <Button variant="secondary" onClick={onCancel} isDisabled={isBusy}>
          Cancel
        </Button>
      )}
      primaryAction={(
        <Button
          variant="brand"
          onClick={onSubmit}
          isLoading={isBusy}
          loadingText={loadingText}
          isDisabled={!canSubmit}
          leftIcon={warnRecipient ? <WarningTwoIcon aria-hidden="true" /> : undefined}
          fontSize={intent === "sponsored" ? "sm" : undefined}
          sx={intent === "deploy" ? { "@media (max-width: 350px)": { fontSize: "xs" } } : undefined}
        >
          {intent === "sponsored" ? "Sign gas-free transfer"
            : intent === "deploy" ? "Review deployment" : "Review send"}
        </Button>
      )}
    />
  );
}
