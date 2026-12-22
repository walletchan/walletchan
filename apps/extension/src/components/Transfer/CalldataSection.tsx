import { useEffect, useId, useRef, type Ref } from "react";
import { CloseIcon } from "@chakra-ui/icons";
import { Box, Button, HStack, IconButton, Text, Textarea, Tooltip, useDisclosure } from "@chakra-ui/react";
import { NativeCalldataDecodeModal } from "@/components/NativeCalldataDecodeModal";
import { useTheme } from "@/theme";
import type { TransferPreparation } from "./hooks/useTransferPreparation";

interface CalldataSectionProps {
  inputRef: Ref<HTMLTextAreaElement>;
  isDisabled: boolean;
  preparation: TransferPreparation;
  decodeDisabledReason: string | null;
  fromAddress: string;
  resolvedAddress: string | null;
  chainId: number;
}

export function CalldataSection({
  inputRef,
  isDisabled,
  preparation,
  decodeDisabledReason,
  fromAddress,
  resolvedAddress,
  chainId,
}: CalldataSectionProps) {
  const { tokens } = useTheme();
  const fieldId = useId();
  const dataPanel = useRef<HTMLDivElement>(null);
  const decodeModal = useDisclosure();
  const {
    hexData,
    setHexData,
    removeCalldata,
    trimmedHexData,
    isHexDataValid,
    hasNativeCalldata,
    isContractDeployment,
  } = preparation;
  const byteCount = hasNativeCalldata ? (trimmedHexData.length - 2) / 2 : 0;
  const canOpenDecoder = hasNativeCalldata && !isContractDeployment && decodeDisabledReason === null;
  const byteLabel = byteCount === 1 ? "1 byte" : byteCount.toLocaleString("en-US") + " bytes";

  // Pasting data can grow the editor and reveal actions below the caret.
  useEffect(() => {
    const panel = dataPanel.current;
    if (!panel) return;
    const observer = new ResizeObserver(() => {
      if (panel.contains(document.activeElement)) panel.scrollIntoView({ block: "nearest" });
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <Box ref={dataPanel} scrollMarginBottom={3}>
        <HStack minH="32px" justify="space-between" mb={1}>
          <Text as="label" htmlFor={fieldId} color="fg.secondary" fontSize="sm" fontWeight="600">
            {isContractDeployment ? "Deployment bytecode" : "Transaction data"}
          </Text>
          <HStack spacing={1}>
            {isContractDeployment && hasNativeCalldata && (
              <Text fontSize="xs" color="fg.secondary">{byteLabel}</Text>
            )}
            <IconButton
              aria-label={isContractDeployment ? "Cancel deployment" : "Remove transaction data"}
              title={isContractDeployment ? "Cancel deployment" : "Remove transaction data"}
              icon={<CloseIcon boxSize="11px" />}
              variant="ghost"
              size="sm"
              mr={-2}
              color="fg.secondary"
              isDisabled={isDisabled}
              onClick={removeCalldata}
            />
          </HStack>
        </HStack>
        <Box
          bg="surface.raised"
          border={tokens.borders.thin}
          borderRadius={tokens.radii.input}
          borderColor={isHexDataValid ? "border.default" : "chart.negative"}
          _focusWithin={isHexDataValid ? { borderColor: "border.focus", boxShadow: "focus" } : undefined}
        >
          <Textarea
            id={fieldId}
            ref={inputRef}
            aria-label={isContractDeployment ? "Deployment bytecode in hex" : "Transaction data in hex"}
            isDisabled={isDisabled}
            onFocus={() => dataPanel.current?.scrollIntoView({ block: "nearest" })}
            aria-describedby={isHexDataValid ? undefined : fieldId + "-error"}
            placeholder={isContractDeployment ? "Paste bytecode (0x…)" : "Paste hex data (0x…)"}
            value={hexData}
            onChange={(event) => setHexData(event.target.value)}
            isInvalid={!isHexDataValid}
            variant="unstyled"
            display="block"
            autoComplete="off"
            spellCheck={false}
            rows={1}
            resize="none"
            minH="50px"
            maxH="130px"
            px={3}
            py="15px"
            fontFamily="mono"
            fontSize="sm"
            lineHeight="20px"
            color="fg.primary"
            _placeholder={{ color: "fg.muted", fontFamily: "body" }}
            sx={{
              fieldSizing: "content",
              "@supports not (field-sizing: content)": { minH: hexData.length > 30 ? "90px" : "50px" },
            }}
          />
          {hasNativeCalldata && !isContractDeployment && (
            <HStack
              mx={3}
              minH="40px"
              justify="space-between"
              borderTop={tokens.borders.thin}
              borderColor="border.default"
            >
              <Text fontSize="xs" color="fg.secondary">{byteLabel}</Text>
              <Tooltip label={decodeDisabledReason} fontSize="xs" hasArrow isDisabled={canOpenDecoder}>
                <Box as="span">
                  <Button
                    variant="ghost"
                    size="sm"
                    px={1}
                    mr={-1}
                    fontSize="xs"
                    color="accent.secondary"
                    isDisabled={!canOpenDecoder}
                    onClick={decodeModal.onOpen}
                  >
                    Decode
                  </Button>
                </Box>
              </Tooltip>
            </HStack>
          )}
        </Box>
        {!isHexDataValid && (
          <Text id={fieldId + "-error"} role="alert" fontSize="xs" color="chart.negative" mt={1}>
            Use 0x followed by pairs of hex digits.
          </Text>
        )}
      </Box>
      {canOpenDecoder && resolvedAddress && (
        <NativeCalldataDecodeModal
          isOpen={decodeModal.isOpen}
          onClose={decodeModal.onClose}
          calldata={trimmedHexData}
          from={fromAddress}
          to={resolvedAddress}
          chainId={chainId}
        />
      )}
    </>
  );
}
