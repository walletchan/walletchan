import { Box, Skeleton, Stack, usePrefersReducedMotion } from "@chakra-ui/react";
import { useContext } from "react";
import { ReceiptLayoutContext } from "@/app/receiptLayout";
import { ScreenBody, ScreenSection, SkeletonRow } from "@/components/ui";

export function BalancePlaceholder({ rows }: { rows: number[] }) {
  const reduced = usePrefersReducedMotion();
  return (
    <ScreenSection title="Balance changes">
      <Stack role="status" aria-label="Waiting for balance changes" spacing={1} pb={2}
        bg="surface.raised" borderWidth="1px" borderColor="border.default" borderRadius="lg">
        {rows.map((count, i) => (
          <Box key={i}>
            <Box pt={2.5} pb={0.5} px={3} display="flex" alignItems="center" h="30px">
              <Skeleton h="12px" w={i ? "72px" : "54px"} borderRadius="sm"
                startColor="surface.sunken" endColor="surface.raisedHover" animation={reduced ? "none" : undefined} />
            </Box>
            {Array.from({ length: count }, (_, j) => <SkeletonRow key={j} as="div" density="compact" h="54.4px" />)}
          </Box>
        ))}
      </Stack>
    </ScreenSection>
  );
}

export function CallsPlaceholder({ count }: { count: number }) {
  return <Box role="status" aria-label="Loading transaction calls" bg="surface.raised" borderRadius="lg">
    {Array.from({ length: Math.min(count, 4) }, (_, i) => <SkeletonRow key={i} as="div" showMeta={false} />)}
  </Box>;
}

export function SubmissionPlaceholder() {
  const layout = useContext(ReceiptLayoutContext);
  return (
    <ScreenBody py={3}>
      <Stack spacing={5}>
        <Stack h="128px" align="center" justify="center" spacing={3} role="status" aria-label="Loading transaction">
          <Box boxSize="36px" borderRadius="lg" bg="surface.raised" />
          <Box w="124px" h="16px" borderRadius="sm" bg="surface.raised" />
          <Box w="90px" h="12px" borderRadius="sm" bg="surface.raised" />
        </Stack>
        {!!layout?.rows?.length && <BalancePlaceholder rows={layout.rows} />}
        {!!layout?.calls && (
          <ScreenSection title="Transaction summary">
            <CallsPlaceholder count={layout.calls} />
          </ScreenSection>
        )}
      </Stack>
    </ScreenBody>
  );
}
