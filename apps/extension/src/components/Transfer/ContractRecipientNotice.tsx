import { WarningTwoIcon } from "@chakra-ui/icons";
import { Box, Checkbox, HStack, Text, VStack } from "@chakra-ui/react";
import { useTheme } from "@/theme";

export function ContractRecipientNotice({
  acknowledgeContract,
  setAcknowledgeContract,
  description = "Only continue if this contract accepts direct token transfers. Otherwise, your tokens may be permanently stuck.",
  acknowledgement = "I understand the risk and want to continue",
}: {
  acknowledgeContract: boolean;
  setAcknowledgeContract: (checked: boolean) => void;
  description?: string;
  acknowledgement?: string;
}) {
  const { tokens } = useTheme();
  return (
    <Box
      mt={2}
      border={tokens.borders.thin}
      borderColor={
        acknowledgeContract ? "status.warning.border" : "border.default"
      }
      borderRadius="lg"
      bg="surface.raised"
      px={3}
      py={3}
      transition={tokens.motion.transitionBase}
    >
      <VStack align="stretch" spacing={3}>
        <HStack spacing={2.5} align="flex-start">
          <Box
            display="flex"
            alignItems="center"
            justifyContent="center"
            boxSize="28px"
            flexShrink={0}
            borderRadius="md"
            bg="status.warning.bg"
            color="status.warning.fg"
          >
            <WarningTwoIcon boxSize="14px" />
          </Box>
          <Box minW={0} pt="1px">
            <Text
              fontSize="sm"
              fontWeight="700"
              color="fg.primary"
              lineHeight="short"
            >
              Smart contract recipient
            </Text>
            <Text
              mt={1}
              fontSize="xs"
              fontWeight="500"
              color="fg.secondary"
              lineHeight="base"
            >
              {description}
            </Text>
          </Box>
        </HStack>
        <Checkbox
          isChecked={acknowledgeContract}
          onChange={(event) =>
            setAcknowledgeContract(event.target.checked)
          }
          size="sm"
          alignItems="center"
          minH="36px"
          w="full"
          px={2.5}
          py={2}
          border={tokens.borders.thin}
          borderColor={
            acknowledgeContract ? "status.warning.border" : "border.subtle"
          }
          borderRadius="md"
          bg={acknowledgeContract ? "status.warning.tint" : "surface.sunken"}
          transition={tokens.motion.transitionBase}
          sx={{
            "& .chakra-checkbox__control": {
              borderWidth: "1px",
              borderColor: acknowledgeContract
                ? "status.warning.fg"
                : "border.strong",
              bg: acknowledgeContract
                ? "status.warning.fg"
                : "surface.raised",
              color: acknowledgeContract ? "fg.inverse" : undefined,
              boxShadow: "none",
              _hover: {
                borderColor: "status.warning.fg",
              },
              _focusVisible: {
                borderColor: "border.focus",
                boxShadow: tokens.shadows.focus,
              },
            },
            "& .chakra-checkbox__label": {
              flex: 1,
              fontSize: "xs",
              fontWeight: 600,
              color: "fg.primary",
              lineHeight: "short",
            },
          }}
        >
          {acknowledgement}
        </Checkbox>
      </VStack>
    </Box>
  );
}
