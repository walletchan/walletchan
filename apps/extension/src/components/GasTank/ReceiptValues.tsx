import { Flex, HStack, Text, Tooltip } from "@chakra-ui/react";
import TokenLogo from "../TokenLogo";
import { formatTokenAmount } from "@/lib/tokenFormatUtils";
import { Fuel } from "./Fuel";

export function GasTankLabel({name}: {name?:string}) {
  return <HStack spacing={1}><Flex color="accent.highlight"><Fuel size="16px" /></Flex><Text minW={0} overflowWrap="anywhere">{name ?? "Gas Tank"}</Text></HStack>;
}

export function TokenAmount({ value, logo, nativeChainId }: { value: string; logo?: string | null; nativeChainId?: number }) {
  const split = value.indexOf(" ");
  if (split < 0 || (!logo && !nativeChainId)) return <>{value}</>;
  const symbol = value.slice(split + 1);
  const raw = value.slice(0, split);
  const amount = nativeChainId ? formatTokenAmount(raw) : raw;
  const shortened = amount !== raw;
  const content = <HStack role="group" aria-label={amount + " " + symbol} spacing={1} justify="end" tabIndex={shortened ? 0 : undefined}
    sx={amount.length > 14 ? { "@media (max-width: 349px)": { fontSize: "xs" } } : undefined}>
    <Text minW={0}>{amount}</Text>
    <TokenLogo symbol={symbol} logoUrl={logo} nativeChainId={nativeChainId} size="15px" alt="" />
    <Text>{symbol}</Text>
  </HStack>;
  return shortened ? <Tooltip label={value} hasArrow={false}>{content}</Tooltip> : content;
}
