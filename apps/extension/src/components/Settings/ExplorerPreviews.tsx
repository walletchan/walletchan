import { CopyIcon } from "@chakra-ui/icons";
import { Box, Flex, Image, Text } from "@chakra-ui/react";

// Keep the examples independent of account storage and the live decoder.
type PreviewProps = { enabled: boolean };
const recipient = "0x7a2B…4F91";

function WalletMark() {
  return <Image src="/walletchan-icon.png" alt="" boxSize="16px" />;
}

export function DecodedTransactionPreview({ enabled }: PreviewProps) {
  return (
    <Box px={3} pb={1}>
      <Flex align="center" minH="38px" borderBottom="1px solid" borderColor="border.default" fontWeight="600">
        <Text px={2} py={2} color={enabled ? "fg.secondary" : "fg.primary"}>
          Etherscan
        </Text>
        {enabled && (
          <Flex align="center" gap={1.5} px={2} py={2} borderBottom="2px solid" borderColor="accent.highlight">
            <WalletMark /> WalletChan
          </Flex>
        )}
      </Flex>
      {enabled ? (
        [["Action", "Send tokens"], ["Amount", "250 USDC"], ["To", recipient]].map(([key, value]) => (
          <Flex key={key} justify="space-between" align="center" minH="32px" borderBottom="1px solid"
            borderColor="border.subtle" _last={{ borderBottom: 0 }}>
            <Text color="fg.secondary">{key}</Text>
            <Text fontWeight="600">{value}</Text>
          </Flex>
        ))
      ) : (
        <Text fontFamily="mono" color="fg.secondary" py={2} h="96px" lineHeight="16px" overflow="hidden" overflowWrap="anywhere">
          0xa9059cbb0000000000000000000000007a2b000000000000000000000000000000004f91000000000000000000000000000000000000000000000000000000000ee6b280
        </Text>
      )}
    </Box>
  );
}

export function AddressLabelsPreview({ enabled }: PreviewProps) {
  return (
    <Box px={3}>
      {[["From", "0x8D31…21c4", "Main"], ["To", recipient, "Alice"]].map(([role, address, label]) => (
        <Flex key={role} align="center" gap={2} minH="42px" borderBottom="1px solid"
          borderColor="border.subtle" _last={{ borderBottom: 0 }}>
          <Text color="fg.secondary" minW="36px">{role}</Text>
          <Text color="accent.secondary" fontWeight="500">{address}</Text>
          {enabled && (
            <Flex align="center" gap={1} bg="accent.highlight" color="accentFg.highlight"
              pl={1} pr={1.5} py="1px" borderRadius="5px" fontWeight="600">
              <WalletMark /> {label}
            </Flex>
          )}
          <CopyIcon color="fg.secondary" />
        </Flex>
      ))}
    </Box>
  );
}
