import { useRef } from "react";
import { useTheme } from "@/theme";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { AdaptiveBalance } from "./AdaptiveBalance";
import { balanceSliderLabel } from "./balanceSlider";
import {
  Box, Button, HStack, Input, type InputProps, Slider, SliderFilledTrack,
  SliderThumb, SliderTrack, Text,
} from "@chakra-ui/react";
import {
  BALANCE_SLIDER_SNAP_POINTS,
  snapBalanceSliderValue,
  useSliderValueSound,
} from "@/sounds/useSliderValueSound";

export function AdaptiveAmountInput({ value, ...props }: InputProps & { value: string }) {
  return (
    <Box flex={1} minW={0} sx={{ containerType: "inline-size" }}>
      <Input
        variant="unstyled"
        value={value}
        title={value || undefined}
        h="40px"
        fontFamily="mono"
        fontWeight="500"
        fontSize={`clamp(12px, (100cqi - 3px) / ${Math.max(1, value.length) * 0.6}, 20px)`}
        color="fg.primary"
        textOverflow="ellipsis"
        _placeholder={{ color: "fg.muted", opacity: 1 }}
        _focus={{ textOverflow: "clip", _placeholder: { color: "fg.secondary" } }}
        _readOnly={{ color: "fg.primary", cursor: "default" }}
        {...props}
      />
    </Box>
  );
}

interface AmountEntryProps {
  id?: string;
  label: string;
  amount: string;
  token: PortfolioToken | null;
  sliderLabel: string;
  sliderValue?: number;
  onSliderChange: (percent: number) => void;
  isUsdMode: boolean;
  canToggleMode: boolean;
  invalid?: boolean;
  modeSwitchLabel: string;
  maxReady?: boolean;
  onAmountChange: (amount: string) => void;
  onToggleMode: () => void;
  onMax: () => void;
}

export function AmountEntry({
  id, label, amount, token, isUsdMode, canToggleMode, modeSwitchLabel,
  sliderLabel, sliderValue, onSliderChange,
  invalid, maxReady = true, onAmountChange, onToggleMode, onMax,
}: AmountEntryProps) {
  return (
    <>
      <HStack minW={0} spacing={1} h="var(--asset-row-height, 50px)">
        {isUsdMode && (
          <Text fontFamily="mono" fontSize="lg" color="fg.secondary">$</Text>
        )}
        <AdaptiveAmountInput
          id={id}
          isInvalid={invalid}
          aria-label={isUsdMode ? label + " in USD" : label}
          placeholder="0.0"
          value={amount}
          onChange={(event) => {
            if (/^\d*\.?\d*$/.test(event.target.value)) {
              onAmountChange(event.target.value);
            }
          }}
          inputMode="decimal"
          autoComplete="off"
        />
        {canToggleMode && (
          <Button
            aria-label={isUsdMode
              ? `Enter amount in ${token?.symbol.toUpperCase() ?? "token"}`
              : "Enter amount in USD"}
            size="xs"
            variant="ghost"
            minW={0}
            maxW="40%"
            h="40px"
            px={1}
            fontSize="xs"
            color="fg.secondary"
            fontWeight="600"
            title={modeSwitchLabel}
            onClick={onToggleMode}
            _hover={{ color: "accent.secondary", bg: "surface.sunken" }}
          >
            <Text minW={0} isTruncated>{modeSwitchLabel}</Text>
          </Button>
        )}
        <Button
          size="xs"
          variant="ghost"
          color="accent.secondary"
          fontWeight="800"
          flexShrink={0}
          h="40px"
          px={1}
          onClick={onMax}
          isDisabled={!maxReady}
          title={maxReady ? "Use the maximum spendable balance" : "Calculating gas reserve"}
          _hover={{ bg: "surface.sunken" }}
        >
          MAX
        </Button>
      </HStack>
      {token && (
        <Box pb={2.5}>
          {sliderValue !== undefined && (
            <Box mb={1}>
              <BalanceSlider
                label={sliderLabel}
                sliderValue={sliderValue}
                maxReady={maxReady}
                onSliderChange={onSliderChange}
              />
            </Box>
          )}
          <AdaptiveBalance token={token} />
        </Box>
      )}
    </>
  );
}

export function BalanceSlider({
  label, sliderValue, onSliderChange, maxReady = true, max = 100,
  discretePercent,
}: {
  label: string;
  sliderValue: number;
  onSliderChange: (value: number) => void;
  maxReady?: boolean;
  max?: number;
  /** Tiny balances step in indivisible units instead of snapping to percentages. */
  discretePercent?: (position: number) => number;
}) {
  const { tokens } = useTheme();
  const position = discretePercent ? discretePercent(sliderValue) : sliderValue;
  const valueText = balanceSliderLabel(position);
  const percent = Math.round(position);
  const sound = useSliderValueSound(percent);
  const keyboard = useRef(false);
  return (
    <HStack gridColumn="1 / -1" spacing={3} pl={2} minH="28px">
      <Slider
        aria-label={label}
        aria-valuetext={valueText + " of balance"}
        min={0} max={max} step={1} value={sliderValue} focusThumbOnChange={false}
        onKeyDownCapture={() => { keyboard.current = true; }}
        onPointerDownCapture={() => { keyboard.current = false; }}
        onChangeStart={() => sound.onChangeStart(percent)}
        onChangeEnd={() => sound.onChangeEnd(percent)}
        onChange={(raw) => {
          // Keyboard steps must be able to leave a snap point one percent at a time.
          const next = keyboard.current || discretePercent ? raw : Math.min(max, snapBalanceSliderValue(raw));
          if (next === sliderValue || (next === 100 && !maxReady)) return;
          sound.onValueChange(discretePercent ? discretePercent(next) : next);
          onSliderChange(next);
        }}
      >
        <SliderTrack h="4px">
          <SliderFilledTrack bg="accent.highlight" />
          {!discretePercent && BALANCE_SLIDER_SNAP_POINTS.map((mark) => mark > 0 && mark < max && (
            <Box key={mark} position="absolute" left={mark * 100 / max + "%"} top={0}
              w="2px" h="full" bg={tokens.colorMode === "light" || mark <= sliderValue ? "surface.raised" : "fg.muted"} />
          ))}
        </SliderTrack>
        <SliderThumb boxSize="24px" boxShadow="none" bg="transparent" border="none" transition="none"
          _before={{ content: '""', boxSize: "16px", borderRadius: "md", bg: "accent.highlight",
            border: "2px solid", borderColor: "surface.raised" }} />
      </Slider>
      <Text aria-hidden fontSize="xs" fontWeight="600" color="fg.secondary" minW="40px" whiteSpace="nowrap" flexShrink={0}
        textAlign="right" sx={{ fontVariantNumeric: "tabular-nums" }}>{valueText}</Text>
    </HStack>
  );
}
