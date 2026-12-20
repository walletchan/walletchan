import { useRef } from "react";
import { Box, HStack, Slider, SliderFilledTrack, SliderThumb, SliderTrack, Text } from "@chakra-ui/react";
import { BALANCE_SLIDER_SNAP_POINTS, snapBalanceSliderValue, useSliderValueSound } from "@/sounds/useSliderValueSound";
import { balanceSlider, type InputAsset } from "./model";

export function AmountSlider({ item, network, update }: {
  item: InputAsset;
  network: string;
  update: (amount: string) => void;
}) {
  const { position, label, percent, discrete, max, amountAt } = balanceSlider(item);
  const sound = useSliderValueSound(percent);
  const keyboard = useRef(false);
  if (!max) return null;
  return (
    <HStack spacing={3} pl={2} minH="28px">
      <Slider
        aria-label={item.token.symbol + " balance on " + network}
        aria-valuetext={label + " of balance"}
        min={0} max={max} step={1} value={position} focusThumbOnChange={false}
        onKeyDownCapture={() => { keyboard.current = true; }}
        onPointerDownCapture={() => { keyboard.current = false; }}
        onChangeStart={() => sound.onChangeStart(percent)}
        onChangeEnd={() => sound.onChangeEnd(percent)}
        onChange={(raw) => {
          // Keyboard steps must be able to leave a snap point one percent at a time.
          const next = keyboard.current || discrete ? raw : Math.min(max, snapBalanceSliderValue(raw));
          if (next === position) return;
          const amount = next ? amountAt(next) : "";
          sound.onValueChange(discrete ? balanceSlider({ ...item, amount }).percent : next);
          update(amount);
        }}
      >
        <SliderTrack h="4px">
          <SliderFilledTrack bg="accent.highlight" />
          {!discrete && BALANCE_SLIDER_SNAP_POINTS.map((mark) => mark > 0 && mark < max && (
            <Box key={mark} position="absolute" left={mark * 100 / max + "%"} top={0}
              w="2px" h="full" bg={mark <= position ? "surface.raised" : "fg.muted"} />
          ))}
        </SliderTrack>
        <SliderThumb boxSize="24px" boxShadow="none" bg="transparent" border="none" transition="none"
          _before={{ content: '""', boxSize: "16px", borderRadius: "md", bg: "accent.highlight",
            border: "2px solid", borderColor: "surface.raised" }} />
      </Slider>
      <Text aria-hidden fontSize="xs" fontWeight="600" color="fg.secondary" minW="4ch"
        textAlign="right" sx={{ fontVariantNumeric: "tabular-nums" }}>{label}</Text>
    </HStack>
  );
}
