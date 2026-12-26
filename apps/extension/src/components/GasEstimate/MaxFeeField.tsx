import { ChainLinkIcon, PencilIcon } from "./BatchGasIcons";
import { useId, useRef } from "react";
import {
  Box,
  FormControl,
  FormLabel,
  HStack,
  Input,
  Text,
  Tooltip,
  usePrefersReducedMotion,
} from "@chakra-ui/react";

const visibleEditIcon = {
  opacity: 1,
  pointerEvents: "auto",
  transform: "translateY(-50%) translateX(0)",
} as const;
interface MaxFeeFieldProps {
  value: string;
  onChange: (value: string) => void;
  isInvalid: boolean;
  isManual: boolean;
  onEnableEdit: () => void;
  onRelink: () => void;
}

/** Full-width computed/manual Max Fee field with an explicit mode control. */
export function MaxFeeField({
  value,
  onChange,
  isInvalid,
  isManual,
  onEnableEdit,
  onRelink,
}: MaxFeeFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const prefersReducedMotion = usePrefersReducedMotion();

  const handleEnableEdit = () => {
    onEnableEdit();
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  };

  return (
    <FormControl isInvalid={isInvalid} minW={0}>
      <HStack
        justify="space-between"
        spacing={2}
        minW={0}
        minH={isManual ? "24px" : "18px"}
      >
        <HStack spacing={1} minW={0}>
          <FormLabel
            htmlFor={inputId}
            m={0}
            fontSize="2xs"
            color="text.tertiary"
            fontWeight="600"
            lineHeight="short"
          >
            Max fee
          </FormLabel>
          {isManual ? (
            <Tooltip
              label="Restore automatic Max Fee calculation."
              fontSize="2xs"
              hasArrow
              openDelay={300}
            >
              <HStack
                as="button"
                type="button"
                aria-label="Restore automatic Max Fee"
                onClick={onRelink}
                spacing={1}
                minH="24px"
                px={1}
                borderRadius="md"
                color="text.tertiary"
                cursor="pointer"
                _hover={{ color: "text.secondary", bg: "surface.raisedHover" }}
                _active={{ bg: "surface.sunken" }}
                _focus={{ outline: "none" }}
                _focusVisible={{ boxShadow: "focus" }}
              >
                <PencilIcon boxSize="9px" />
                <Text fontSize="2xs" fontWeight="700">
                  Edited
                </Text>
              </HStack>
            </Tooltip>
          ) : (
            <Tooltip
              label="Max Fee follows Priority Fee changes."
              fontSize="2xs"
              hasArrow
              openDelay={300}
            >
              <HStack
                spacing={0.5}
                color="text.tertiary"
              >
                <ChainLinkIcon boxSize="9px" />
                <Text fontSize="2xs" fontWeight="700">
                  Auto
                </Text>
              </HStack>
            </Tooltip>
          )}
        </HStack>
        <Text
          flexShrink={0}
          mr={2}
          fontSize="9px"
          lineHeight="shorter"
          color="text.tertiary"
          fontWeight="600"
        >
          Gwei
        </Text>
      </HStack>

      <Box
        position="relative"
        role="group"
        minW={0}
        mt={isManual ? 1 : 0}
      >
        <Input
          id={inputId}
          ref={inputRef}
          size="xs"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          w="full"
          textAlign="right"
          fontFamily="mono"
          fontWeight="700"
          fontSize="sm"
          isInvalid={isInvalid}
          isReadOnly={!isManual}
          px={3}
          h="40px"
          minH="40px"
          bg={!isManual ? "surface.sunken" : undefined}
          cursor={!isManual ? "default" : "text"}
          sx={{ fontVariantNumeric: "tabular-nums" }}
        />
        {!isManual && (
          <HStack
            as="button"
            type="button"
            aria-label="Edit Max Fee manually"
            onClick={handleEnableEdit}
            spacing={1}
            position="absolute"
            right={2}
            top="50%"
            minH="28px"
            px={2}
            borderRadius="md"
            bg="surface.raisedHover"
            color="accent.highlight"
            cursor="pointer"
            opacity={0}
            pointerEvents="none"
            transform={
              prefersReducedMotion
                ? "translateY(-50%)"
                : "translateY(-50%) translateX(6px)"
            }
            transition={
              prefersReducedMotion
                ? "none"
                : "opacity 140ms cubic-bezier(0.23, 1, 0.32, 1), transform 140ms cubic-bezier(0.23, 1, 0.32, 1)"
            }
            _groupHover={visibleEditIcon}
            _groupFocusWithin={visibleEditIcon}
            _focus={{ outline: "none" }}
            _focusVisible={{ ...visibleEditIcon, boxShadow: "focus" }}
          >
            <PencilIcon boxSize="9px" />
            <Text fontSize="2xs" fontWeight="700">
              Edit?
            </Text>
          </HStack>
        )}
      </Box>
    </FormControl>
  );
}
