import { useRef, useState } from "react";
import { InfoOutlineIcon, RepeatIcon } from "@chakra-ui/icons";
import { Box, Button, Flex, HStack, Input, Stack, Text } from "@chakra-ui/react";
import { MIN_REFILL_USD, normalizeRefillAmount } from "@/constants/refillAmount";
import { StickyActionBar } from "@/components/ui";
import { Fuel, Row } from "./TankOverview";

const options = ["0.50", "1.00", "Custom"] as const;
const card = {
  bg: "surface.raised", borderWidth: "1px", borderColor: "border.default",
  borderRadius: "xl", overflow: "hidden",
};

export function RefillSetting({ amount, open }: { amount: string; open: () => void }) {
  return <Box {...card}>
    <Row showChevron title="Refill per transaction" end={"$" + amount} click={open} />
  </Box>;
}

export function RefillAmount({ amount, onSelect }: {
  amount: string;
  onSelect: (value: string) => Promise<void>;
}) {
  const [choice, setChoice] = useState(() => options.find(value => value === amount) ?? "Custom");
  const [draft, setDraft] = useState(choice === "Custom" ? amount : "");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const custom = choice === "Custom";
  const value = custom ? draft : choice;
  const normalized = normalizeRefillAmount(value);
  const invalid = !!value && !normalized;

  function choose(option: typeof options[number]) {
    setChoice(option);
    setFailed(false);
    if (option === "Custom") {
      requestAnimationFrame(() => {
        input.current?.focus();
        input.current?.select();
      });
    }
  }

  async function save() {
    if (!normalized || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await onSelect(normalized);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Stack as="form" flex={1} spacing={5} onSubmit={event => { event.preventDefault(); void save(); }}>
      <Box flex={1} maxH="64px" />
      <Stack align="center" spacing={2}>
        <HStack spacing={1.5} color="fg.secondary" fontSize="sm" fontWeight="medium">
          <Flex color="accent.highlight"><Fuel size="17px" /></Flex>
          <Text>Minimum refill</Text>
        </HStack>
        <Flex align="center" justify="center" maxW="full"
          fontSize={value.length > 10 ? "24px" : value.length > 7 ? "32px" : "40px"}
          fontWeight="bold" sx={{ fontVariantNumeric: "tabular-nums" }} lineHeight="1.2"
          borderBottomWidth="2px" borderColor="transparent" _focusWithin={{ borderColor: custom ? "accent.highlight" : "transparent" }}>
          {custom ? <>
            <Text as="span" color={value ? "fg.primary" : "fg.muted"}>$</Text>
            <Input ref={input} variant="unstyled" aria-label="Custom refill amount in USD"
              inputMode="decimal" autoComplete="off" placeholder={MIN_REFILL_USD} value={value}
              fontSize="inherit" fontWeight="inherit" lineHeight="inherit" minW={0}
              w={Math.max(value.length, 4) + "ch"} sx={{ fieldSizing: "content", "@supports (field-sizing: content)": { width: "auto" } }}
              isDisabled={saving} isInvalid={invalid} _placeholder={{ color: "fg.muted" }}
              onChange={event => {
                setDraft(event.target.value.replace(",", "."));
                setChoice("Custom");
                setFailed(false);
              }} />
          </> : (
            <Box as="button" type="button" aria-label={"Edit refill amount, $" + value} disabled={saving}
              onClick={() => { setDraft(value); choose("Custom"); }} cursor="text">
              ${value}
            </Box>
          )}
        </Flex>
        {invalid && <Text role="alert" fontSize="xs" color="status.error.emphasis">
          Enter at least ${MIN_REFILL_USD} with up to 2 decimal places.
        </Text>}
      </Stack>
      <HStack role="group" aria-label="Refill amount" spacing={2}>
        {options.map(option => {
          const selected = choice === option;
          return <Button key={option} type="button" variant="secondary" flex={1} px={1}
            aria-pressed={selected} isDisabled={saving} onClick={() => choose(option)}
            borderWidth="1px" borderColor={selected ? "accent.highlight" : "border.default"}
            color={selected ? "accent.highlight" : "fg.primary"}
            bg={selected ? "color-mix(in srgb, var(--chakra-colors-accent-highlight) 9%, var(--chakra-colors-surface-raised))" : "surface.raised"}
            _hover={{ borderColor: "accent.highlight" }}>
            {option === "Custom" ? option : "$" + option}
          </Button>;
        })}
      </HStack>
      <Stack borderTopWidth="1px" borderColor="border.subtle" pt={5} spacing={4} color="fg.secondary" fontSize="sm">
        <HStack align="start" spacing={3}>
          <InfoOutlineIcon mt="3px" boxSize={4} />
          <Text>This is the minimum amount that'll be sent to cover gas fees. Unused remains in the account for future transactions.</Text>
        </HStack>
        <HStack align="start" spacing={3}>
          <RepeatIcon mt="3px" boxSize={4} />
          <Text>Relay charges a fee per refill. A larger amount can reduce how often you pay it.</Text>
        </HStack>
      </Stack>
      <Box flex={3} />
      <Box mx={-4} mb={-4} position="sticky" bottom={-4} zIndex={2}>
        <StickyActionBar
          notice={failed && <Text role="alert" color="status.error.emphasis" fontSize="sm">Couldn’t save the refill amount. Try again.</Text>}
          primaryAction={<Button type="submit" variant="brand" isDisabled={!normalized} isLoading={saving}>Save</Button>}
        />
      </Box>
    </Stack>
  );
}
