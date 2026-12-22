import { Box, HStack, Icon } from "@chakra-ui/react";
import { receiptSendTokens, SEND_ICON_LIMIT } from "@/chrome/history/sendTokens";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";
import TokenLogo from "@/components/TokenLogo";

/** The same send order and image policy on the timeline and the receipt. */
export function SendTokenStack({ tx, detail = false }: { tx: CompletedTransaction; detail?: boolean }) {
  const tokens = (tx.sendTokens ?? receiptSendTokens(tx, tx.assetChanges?.erc20Transfers ?? []))
    .filter(token => token.native || token.symbol || token.logoUrl)
    .slice(0, SEND_ICON_LIMIT);
  const size = detail ? 36 : 24;
  const surface = detail ? "bg.base" : "surface.raised";

  if (!tokens.length) {
    return (
      <Box display="grid" placeItems="center" boxSize={detail ? "40px" : "32px"} bg="surface.sunken" rounded="full">
        <Icon viewBox="0 0 24 24" boxSize={detail ? 6 : 5} color="accent.highlight" fill="none"
          stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
          <ellipse cx="12" cy="6" rx="8" ry="3.5" />
          <path d="M4 6v12c0 4.7 16 4.7 16 0V6M4 10c0 4.7 16 4.7 16 0M4 14c0 4.7 16 4.7 16 0" />
        </Icon>
      </Box>
    );
  }

  return (
    <HStack spacing={0} h={detail ? "40px" : "32px"}
      pb={detail ? 0 : 1} pr={detail ? 0 : 1} aria-hidden>
      {tokens.map((token, index) => (
        <Box key={index} position="relative" rounded="full" bg={surface}
          outline="2px solid" outlineColor={surface}
          ml={index ? (detail ? "-12px" : "-10px") : 0}>
          <TokenLogo symbol={token.symbol} logoUrl={token.logoUrl}
            nativeChainId={token.native ? tx.chainId : undefined}
            size={size + "px"} fontSize={detail ? "9px" : "7px"} />
        </Box>
      ))}
    </HStack>
  );
}
