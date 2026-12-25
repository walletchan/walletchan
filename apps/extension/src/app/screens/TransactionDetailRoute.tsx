import { SubmissionPlaceholder } from "@/components/TransactionDetails/ReceiptPlaceholders";
import { AppHeader, AppScreen } from "@/components/ui";
import { Box } from "@chakra-ui/react";
import { Suspense, type ReactNode } from "react";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";
import { TxDetailScreen, UnshieldDetailScreen } from "@/app/lazyScreens";
import type { UnshieldOperation } from "@/components/Shield/model/unshield";

import type { TxDetailScreenProps } from "@/components/TxDetailScreen";

interface TransactionDetailRouteProps {
  loading?: boolean;
  onUnlockRefill?: () => void;
  retryAccount?: TxDetailScreenProps["retryAccount"];
  onRetrySwap?: TxDetailScreenProps["onRetrySwap"];
  isFullscreenTab: boolean;
  transaction: CompletedTransaction | null;
  unshieldOperation: UnshieldOperation | null;
  fallback: ReactNode;
  onBackTransaction: () => void;
  onBackUnshield: () => void;
  onUnshield: () => void;
}

/** Shared App frame for ordinary and Privacy Pools transaction details. */
export default function TransactionDetailRoute({
  loading, onUnlockRefill, onRetrySwap, retryAccount,
  isFullscreenTab,
  transaction,
  unshieldOperation,
  fallback,
  onBackTransaction,
  onBackUnshield,
  onUnshield,
}: TransactionDetailRouteProps) {
  return (
    <Box bg="bg.base" h="100%" display="flex" flexDirection="column">
      <Box
        maxW={isFullscreenTab ? "480px" : "100%"}
        mx="auto"
        w="100%"
        h="100%"
        display="flex"
        flexDirection="column"
        minH={0}
      >
        <Suspense fallback={fallback}>
          {loading ? (
            <AppScreen>
              <AppHeader title="Transaction details" onBack={onBackTransaction} />
              <SubmissionPlaceholder />
            </AppScreen>
          ) : unshieldOperation ? (
            <UnshieldDetailScreen
              operation={unshieldOperation}
              onBack={onBackUnshield}
            />
          ) : transaction ? (
            <TxDetailScreen key={transaction.id} tx={transaction} onUnshield={onUnshield} onBack={onBackTransaction}
              retryAccount={retryAccount} onRetrySwap={onRetrySwap} onUnlockRefill={onUnlockRefill} />
          ) : null}
        </Suspense>
      </Box>
    </Box>
  );
}
