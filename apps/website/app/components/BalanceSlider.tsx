import { Box, Slider, SliderTrack, SliderFilledTrack, SliderThumb, SliderMark } from "@chakra-ui/react";
import { formatUnits } from "viem";

const marks = [0, 25, 50, 75, 100];

export function BalanceSlider({ balance, sliderValue, setSliderValue, setAmount }: {
  balance: bigint;
  sliderValue: number;
  setSliderValue: (value: number) => void;
  setAmount: (value: string) => void;
}) {
  return (
    <Box px={2} pt={2} pb={6}>
      <Slider
        min={0}
        max={100}
        step={1}
        value={sliderValue}
        focusThumbOnChange={false}
        onChange={(value) => {
          const snapped = marks.find((mark) => Math.abs(value - mark) <= 3) ?? value;
          setSliderValue(snapped);
          setAmount(snapped ? formatUnits((balance * BigInt(snapped)) / 100n, 18) : "");
        }}
      >
        {marks.map((pct) => (
          <SliderMark
            key={pct}
            value={pct}
            mt={3}
            fontSize="xs"
            fontWeight="800"
            color={
              sliderValue >= pct
                ? "bauhaus.blue"
                : "gray.400"
            }
            whiteSpace="nowrap"
            transform="translateX(-50%)"
          >
            {pct}%
          </SliderMark>
        ))}
        <SliderTrack bg="gray.200" h="6px" borderRadius={0}>
          <SliderFilledTrack bg="bauhaus.blue" />
        </SliderTrack>
        <SliderThumb
          boxSize={5}
          bg="bauhaus.blue"
          border="3px solid"
          borderColor="bauhaus.black"
          borderRadius={0}
          _focus={{ boxShadow: "none" }}
        />
      </Slider>
    </Box>
  );
}
