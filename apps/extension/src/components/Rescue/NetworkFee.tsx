import { useState } from "react";
import { HStack, Spinner, Text } from "@chakra-ui/react";
import { formatGwei, parseGwei } from "viem";
import { nativeSymbol } from "./useRescueRoute";
import { getChainConfig } from "@/constants/chainRegistry";
import { rescueFeeCap, rescueRelayLabel } from "@/chrome/rescue/capabilities";
import { validGasLimit, type GasChoice, type GuidedGas } from "@/chrome/rescue/guidedGas";
import type { Review } from "@/chrome/rescue/policy";
import { tierFromTip } from "@/chrome/gas/feePolicy";
import { formatCompactFee, formatWeiToUsd } from "@/lib/gasFormatUtils";
import { GasFeePopover } from "../GasEstimate/GasFeePopover";
import { CustomGasEditor } from "../GasEstimate/CustomGasEditor";
import { useNativePriceUsd } from "../SafeBunker/useNativePriceUsd";
import ChainIcon from "../ChainIcon";
import { RescueRpcSettings } from "./RescueRpcSettings";
import type { NetworkQuote } from "./useGuidedQuotes";

export type GasChange = (review: Review, fees: GasChoice) => void;

type PickerProps = {
  review: Review;
  options: GuidedGas;
  chainId: number;
  price: number | null;
  disabled?: boolean;
  onGasChange: GasChange;
};

function gwei(value: string) {
  return /^\d{1,3}(?:\.\d{0,9})?$|^\.\d{1,9}$/.test(value) ? parseGwei(value) : null;
}

function CustomFees({ review, options, chainId, price, onGasChange, onCancel }: PickerProps & { onCancel: () => void }) {
  const [gas, setGas] = useState(review.gas);
  const [priority, setPriority] = useState(formatGwei(BigInt(review.tip)));
  const [max, setMax] = useState(formatGwei(BigInt(review.maxFee)));
  const [manual, setManual] = useState(options.tier === "custom");
  const base = BigInt(options.baseFee);
  const tip = gwei(priority);
  const cap = rescueFeeCap(chainId);
  const limitValid = validGasLimit(gas);
  const tipValid = tip !== null && tip <= cap && (tip > 0n || review.relay === "public");
  const fee = gwei(max);
  const maxValid = fee !== null && fee > 0n && fee <= cap;
  const valid = limitValid && tipValid && maxValid;
  const covers = valid && fee >= base + tip;
  const cost = valid ? String(BigInt(gas) * fee) : null;
  const symbol = nativeSymbol(chainId);
  function link(value: string) {
    const next = gwei(value);
    setMax(next === null ? "" : formatGwei(tierFromTip(next, "standard", base).maxFeePerGas));
  }
  return (
    <CustomGasEditor
      gasLimit={gas} priorityFee={priority} maxFee={max} baseFee={formatGwei(base)}
      fiatCost={cost ? formatWeiToUsd(cost, price) : null}
      nativeCost={cost ? formatCompactFee(cost, symbol) : "—"}
      gasLimitValid={limitValid} priorityFeeValid={tipValid} maxFeeValid={maxValid}
      allFieldsValid={valid} maxFeeCoversBase={covers} maxFeeManual={manual}
      showActions canSet={covers}
      onGasLimitChange={setGas}
      onPriorityFeeChange={(value) => { setPriority(value); if (!manual) link(value); }}
      onMaxFeeChange={setMax} onEnableMaxFeeEdit={() => setManual(true)}
      onRelinkMaxFee={() => { setManual(false); link(priority); }}
      onCancel={onCancel}
      onSet={() => {
        if (covers) onGasChange(review, {
          gasLimit: gas, maxFeePerGas: String(fee), maxPriorityFeePerGas: String(tip),
        });
      }}
    />
  );
}

function GasPicker(props: PickerProps) {
  const { review, options, chainId, price, onGasChange, disabled } = props;
  const [menu, setMenu] = useState<"tiers" | "custom">();
  const chain = getChainConfig(chainId);
  const displayCost = review.estimatedCost ?? review.maxCost;
  const symbol = nativeSymbol(chainId);
  const fiat = formatWeiToUsd(displayCost, price);
  const native = formatCompactFee(displayCost, symbol);
  const ceilingOnly = !review.estimatedCost;
  return (
    <GasFeePopover
      inlineNetwork={chain.name} expanded={!!menu} isDisabled={disabled}
      onToggle={() => setMenu(menu ? undefined : "tiers")} onClose={() => setMenu(undefined)}
      fiatFee={ceilingOnly && fiat ? "Max " + fiat.replace(/^~/, "") : fiat}
      nativeFee={ceilingOnly && !fiat ? "Max " + native : native}
      estimate={options.estimatedGas
        ? { gasUsed: BigInt(options.estimatedGas), baseFee: BigInt(options.baseFee) }
        : undefined}
      feeNote={`Maximum · ${formatCompactFee(review.maxCost, symbol)}`}
      nativeCurrencySymbol={symbol} nativePriceUsd={price}
      showPicker tiers={options.tiers} gasLimit={BigInt(options.defaultGas)}
      tier={options.tier} selectedTier={options.tier}
      onTierChange={(tier) => {
        if (tier === "custom") return setMenu("custom");
        setMenu(undefined);
        if (tier !== options.tier) onGasChange(review, tier);
      }}
      customEditorOpen={menu === "custom"} fallbackContent={null}
      customEditor={<CustomFees {...props} onCancel={() => setMenu("tiers")}
        onGasChange={(item, fees) => { setMenu(undefined); onGasChange(item, fees); }} />}
    />
  );
}

function WithPrice(props: Omit<PickerProps, "price">) {
  const price = useNativePriceUsd(props.chainId);
  return <GasPicker {...props} price={price} />;
}

export function NetworkFee({ row, price, networks, disabled, onGasChange }: {
  row: NetworkQuote;
  price?: number;
  networks: number[];
  disabled?: boolean;
  onGasChange: GasChange;
}) {
  const { chainId, relay, review, error } = row;
  const name = getChainConfig(chainId).name;
  const picker = review?.gasOptions && {
    chainId, review, options: review.gasOptions, disabled: disabled || row.editing, onGasChange,
  };
  return (
    <HStack minH="44px" px={{ base: 2, sm: 3 }} spacing={{ base: 1, sm: 1.5 }}
      sx={{ "@media (max-width: 339px)": { px: 1.5 } }}
      _notFirst={{ borderTopWidth: "1px", borderColor: "border.subtle" }}>
      <ChainIcon chainId={chainId} size="16px" withChip />
      <Text fontSize="xs" fontWeight="600" maxW="28%" title={name} isTruncated>{name}</Text>
      <RescueRpcSettings networks={networks} disabled={disabled}
        route={{ chainId, relay, label: review?.customRpcHost ?? rescueRelayLabel(relay) }} />
      {picker ? (
        price && price > 0 && Number.isFinite(price)
          ? <GasPicker {...picker} price={price} />
          : <WithPrice {...picker} />
      ) : (
        <HStack flex={1} justify="flex-end">
          {error || row.idle ? <Text fontSize="xs" color="fg.secondary">{error ? "Unavailable" : "—"}</Text> :
            <Spinner size="xs" aria-label="Estimating gas" />}
        </HStack>
      )}
    </HStack>
  );
}
