import { WarningTwoIcon } from "@chakra-ui/icons";
import {
  Box,
  Button,
  HStack,
  Popover,
  PopoverBody,
  PopoverContent,
  PopoverTrigger,
  Portal,
  Text,
  VStack,
} from "@chakra-ui/react";
import { useState } from "react";

import type { ResidualApproval } from "@/chrome/txSimulation";
import { TokenContractPopover } from "@/components/shared/TokenContractPopover";
import TokenLogo from "@/components/TokenLogo";
import type { AssetChangesDisplayProps } from "./types";

type ApprovalCleanup = NonNullable<
  AssetChangesDisplayProps["approvalCleanup"]
>;

function approvalKey(approval: ResidualApproval): string {
  return [
    approval.tokenAddress.toLowerCase(),
    approval.spender.toLowerCase(),
  ].join(":");
}

export function ResidualApprovalBanner({
  approvals,
  cleanup,
  explorerUrl,
  flushBottom = false,
  standalone = false,
}: {
  approvals: ResidualApproval[];
  cleanup?: ApprovalCleanup;
  explorerUrl: string;
  flushBottom?: boolean;
  standalone?: boolean;
}) {
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [allPending, setAllPending] = useState(false);
  const [completed, setCompleted] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  if (approvals.length === 0) return null;
  const remainingApprovals = approvals.filter(
    (approval) => !completed.has(approvalKey(approval)),
  );
  const showRevokeAll = !!cleanup && remainingApprovals.length > 1;

  async function revoke(approval?: ResidualApproval) {
    if (!cleanup) return;
    const fallback = approval ? "Could not add approval cleanup" : "Could not add all approval cleanups";
    if (approval) setPendingKey(approvalKey(approval));
    else setAllPending(true);
    setError(null);
    try {
      const result = approval
        ? await cleanup.onRevoke(approval)
        : await cleanup.onRevokeAll(remainingApprovals);
      if (!result.success) {
        setError(result.error || fallback);
        return;
      }
      const added = approval ? [approval] : remainingApprovals;
      setCompleted((current) => new Set([...current, ...added.map(approvalKey)]));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : fallback);
    } finally {
      if (approval) setPendingKey(null);
      else setAllPending(false);
    }
  }

  return (
    <VStack
      align="stretch"
      spacing={2}
      mx={-3}
      mt={standalone ? 0 : 3}
      mb={flushBottom ? -3 : 0}
      px={3}
      py={2}
      bg="status.warning.tint"
    >
      <HStack align="center" spacing={2}>
        <WarningTwoIcon
          boxSize="14px"
          color="status.warning.fg"
          flexShrink={0}
          aria-hidden
        />
        <Text minW={0} fontSize="sm" fontWeight="700" color="status.warning.fg">
          {approvals.length === 1
            ? "Approval remains after this transaction"
            : "Approvals remain after this transaction"}
        </Text>
      </HStack>

      {approvals.map((approval) => {
        const key = approvalKey(approval);
        const isComplete = completed.has(key);
        const isPending = pendingKey === key;
        const disabledReason = cleanup?.disabledReason;
        return (
          <Box key={key}>
            <HStack justify="space-between" align="center" spacing={2}>
              <HStack minW={0} spacing={2}>
                <TokenLogo
                  logoUrl={approval.logoUrl}
                  symbol={approval.symbol}
                  alt={approval.symbol}
                  size="26px"
                  fontSize="7px"
                />
                <TokenContractPopover
                  address={approval.tokenAddress}
                  explorer={explorerUrl || undefined}
                  symbol={approval.symbol}
                  triggerColor="fg.primary"
                >
                  <Text
                    minW={0}
                    fontSize="sm"
                    fontWeight="700"
                    lineHeight="1.2"
                    noOfLines={1}
                  >
                    {approval.symbol}
                  </Text>
                </TokenContractPopover>
              </HStack>
              {cleanup && (
                <Popover
                  trigger="hover"
                  placement="top-end"
                  openDelay={150}
                  closeDelay={180}
                  gutter={8}
                  isLazy
                >
                  <PopoverTrigger>
                    <Button
                      size="sm"
                      variant="outline"
                      flexShrink={0}
                      minH="36px"
                      h="36px"
                      px={3}
                      fontSize="xs"
                      bg="status.warning.bg"
                      color="status.warning.fg"
                      borderColor="status.warning.border"
                      _hover={{
                        bg: "accent.highlight",
                        color: "accentFg.highlight",
                        borderColor: "accent.highlight",
                      }}
                      isLoading={isPending}
                      isDisabled={
                        isComplete ||
                        allPending ||
                        (!!pendingKey && !isPending) ||
                        !!disabledReason
                      }
                      loadingText="Adding"
                      aria-label="Add an approval revoke call after this transaction"
                      onClick={() => void revoke(approval)}
                    >
                      {isComplete ? "Added" : "Revoke?"}
                    </Button>
                  </PopoverTrigger>
                  <Portal>
                    <PopoverContent
                      w="240px"
                      maxW="calc(100vw - 24px)"
                      _focus={{ outline: "none" }}
                    >
                      <PopoverBody px={3} py={2.5}>
                        <Text fontSize="xs" color="fg.secondary" lineHeight="1.45">
                          Adds batch call at the end of transaction request to
                          revoke allowance
                        </Text>
                      </PopoverBody>
                    </PopoverContent>
                  </Portal>
                </Popover>
              )}
            </HStack>
            {disabledReason && (
              <Text mt={1} pl="34px" fontSize="xs" color="fg.secondary">
                {disabledReason}
              </Text>
            )}
          </Box>
        );
      })}

      {showRevokeAll && (
        <Box pt={1} textAlign="center">
          <Button
            size="sm"
            variant="outline"
            minH="36px"
            h="36px"
            minW="112px"
            px={4}
            fontSize="xs"
            fontWeight="700"
            bg="status.warning.bg"
            color="status.warning.fg"
            borderColor="status.warning.border"
            _hover={{
              bg: "accent.highlight",
              color: "accentFg.highlight",
              borderColor: "accent.highlight",
            }}
            isLoading={allPending}
            isDisabled={!!pendingKey || !!cleanup.disabledReason}
            loadingText="Adding all"
            aria-label={`Add ${remainingApprovals.length} approval revoke calls after this transaction`}
            onClick={() => void revoke()}
          >
            Revoke all
          </Button>
        </Box>
      )}

      {!cleanup && (
        <Text fontSize="xs" color="fg.secondary">
          Revoke this allowance separately after the transaction.
        </Text>
      )}
      {error && (
        <Text role="alert" fontSize="xs" color="status.error.fg">
          {error}
        </Text>
      )}
    </VStack>
  );
}
