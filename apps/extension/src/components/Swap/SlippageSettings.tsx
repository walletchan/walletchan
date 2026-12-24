import { useRef, useState } from "react";
import {
  Button,
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerOverlay,
  HStack,
  Input,
  InputGroup,
  InputRightElement,
  Text,
  useDisclosure,
} from "@chakra-ui/react";
import { SettingsIcon } from "@chakra-ui/icons";
import { SLIPPAGE_PRESETS } from "@/chrome/swapApi";
import { useTheme } from "@/theme";

interface SlippageSettingsProps {
  slippageBps: number;
  onSlippageChange: (bps: number) => void;
}

export default function SlippageSettings({
  slippageBps,
  onSlippageChange,
}: SlippageSettingsProps) {
  const { tokens } = useTheme();
  const sheet = useDisclosure();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [customValue, setCustomValue] = useState("");

  const displayPercent = slippageBps / 100;
  const draft = Math.round(Number(customValue) * 100);
  const valid = draft >= 1 && draft <= 5000;
  const apply = () => {
    if (!valid) return;
    if (draft !== slippageBps) onSlippageChange(draft);
    sheet.onClose();
  };

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        aria-label={`Slippage settings, currently ${displayPercent}%`}
        variant="ghost"
        size="sm"
        minH="32px"
        px={1}
        color="fg.secondary"
        fontSize="xs"
        fontWeight="600"
        rightIcon={<SettingsIcon boxSize={3.5} />}
        onClick={() => {
          setCustomValue(String(displayPercent));
          sheet.onOpen();
        }}
      >
        Slippage {displayPercent}%
      </Button>

      <Drawer
        isOpen={sheet.isOpen}
        onClose={sheet.onClose}
        placement="bottom"
        finalFocusRef={triggerRef}
        returnFocusOnClose
      >
        <DrawerOverlay />
        <DrawerContent
          maxW="480px" mx="auto"
          borderTop={tokens.borders.thin}
          borderColor="border.default"
          borderTopRadius={tokens.radii.modal}
        >
          <DrawerCloseButton aria-label="Close slippage settings" boxSize="44px" />
          <DrawerHeader px={4} pt={5} pb={1} pr={16}>
            <Text as="h2" fontSize="lg">Slippage tolerance</Text>
          </DrawerHeader>
          <DrawerBody px={4} pt={1} pb={0}>
            <HStack spacing={2}>
              {SLIPPAGE_PRESETS.map(bps => {
                const isSelected = draft === bps;
                return (
                  <Button key={bps} type="button" flex={1} minW={0} px={1}
                    variant={isSelected ? "brand" : "outline"} aria-pressed={isSelected}
                    onClick={() => setCustomValue(String(bps / 100))}>
                    {bps / 100}%
                  </Button>
                );
              })}
              <InputGroup w="32%" minW="84px">
                <Input
                  aria-label="Custom tolerance" inputMode="decimal"
                  textAlign="right" px={2} pr={7} h="44px" value={customValue}
                  onFocus={event => event.target.select()}
                  onChange={event => {
                    const value = event.target.value;
                    if (/^\d*\.?\d{0,2}$/.test(value)) setCustomValue(value);
                  }}
                  onKeyDown={event => { if (event.key === "Enter") apply(); }}
                  isInvalid={!valid} aria-describedby="slippage-guidance"
                />
                <InputRightElement h="44px" w={7} pointerEvents="none" color="fg.secondary">%</InputRightElement>
              </InputGroup>
            </HStack>
            <Text id="slippage-guidance" role="status" fontSize="xs" color="status.error.fg"
              mt={!valid || draft > 1000 ? 2 : 0}>
              {!valid ? "Enter 0.01% to 50%." : draft > 1000
                ? "High slippage increases the risk of front-running and a worse price." : null}
            </Text>
          </DrawerBody>
          <DrawerFooter px={4} pt={3} pb="calc(16px + env(safe-area-inset-bottom, 0px))">
            <Button w="full" variant="brand" isDisabled={!valid} onClick={apply}>
              Apply
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </>
  );
}
