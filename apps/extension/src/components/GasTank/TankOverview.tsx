import { Fuel } from "./Fuel";
export { Fuel } from "./Fuel";
import type { ReactNode } from "react";
import { Box, Button, Flex, HStack, Icon, Image, Link, Stack, Text } from "@chakra-ui/react";
import { AddIcon, ArrowForwardIcon, ArrowUpIcon, ChevronRightIcon, ExternalLinkIcon, InfoOutlineIcon } from "@chakra-ui/icons";
import { MAINNET_CHAIN_REGISTRY, getChainConfig } from "@/constants/chainRegistry";
import { ActivityStatusLabel } from "../Activity/ActivityStatus";
import { USDC_LOGO_URL } from "@/constants/externalUrls";
import { isCanonicalUsdc } from "@/constants/canonicalTokens";
import { GasTankLabel, TokenAmount } from "./ReceiptValues";
import ChainIcon from "../ChainIcon";
import TokenLogo from "../TokenLogo";
import { WithdrawalReceipt } from "./WithdrawalReceipt";

const guideChains = ["ethereum", "base", "arbitrum"];
const tokens = { usdc: USDC_LOGO_URL };
const label = { fontSize: "sm", color: "fg.secondary", fontWeight: "medium" };
const card = { bg: "surface.raised", borderWidth: "1px", borderColor: "border.default", borderRadius: "xl", overflow: "hidden" };
function Mark({ src, size = 22 }: { src: string; size?: number }) {
  if (src === USDC_LOGO_URL) return <TokenLogo symbol="USDC" logoUrl={src} size={size+"px"}/>;
  return <Image src={src} alt="" boxSize={size + "px"} borderRadius="full" objectFit="contain" />;
}
export function GasTankGuide({ inline = false, createsSeed }: { inline?: boolean; createsSeed?: boolean }) {
  const steps = [
    ["Top up once", "Your tank holds USDC on Base."],
    ["Choose Gas Tank", "Select it under “Pay network fee with”."],
    ["Get gas on the right chain", "Your wallet gets gas, pays the fee and keeps the rest."],
  ];
  return (
    <Stack spacing={inline ? 3 : 5} py={inline ? 0 : 2} sx={{
      "@media (max-height: 570px)": { gap: inline ? 2 : 3, py: 0 },
      "@media (min-height: 660px)": { gap: 5, py: 2 },
    }}>
      <HStack aria-hidden justify="center" spacing={3} py={1}>
        <Mark src={tokens.usdc} size={32} />
        <ArrowForwardIcon color="fg.muted" />
        <Flex boxSize="50px" borderRadius="full" align="center" justify="center"
          color="accent.highlight" bg="color-mix(in srgb, var(--chakra-colors-accent-highlight) 10%, transparent)">
          <Fuel />
        </Flex>
        <ArrowForwardIcon color="fg.muted" />
        <Box position="relative">
          <Mark src="/chainIcons/ethereum.svg" size={32} />
          <Flex position="absolute" w="max-content" bottom="-10px" left="50%" transform="translateX(-50%)">
            {guideChains.map((chain, index) => (
              <Box key={chain} ml={index ? "-5px" : 0} p="2px" bg="surface.base" borderRadius="full" flexShrink={0}>
                <Mark src={`/chainIcons/${chain}.svg`} size={14} />
              </Box>
            ))}
          </Flex>
        </Box>
      </HStack>
      <Stack as="ol" listStyleType="none" spacing={inline ? 2.5 : 4}>
        {steps.map(([heading, description], index) => (
          <HStack as="li" key={heading} align="start" spacing={3}>
            <Flex boxSize="22px" flexShrink={0} borderRadius="full" align="center" justify="center"
              bg="surface.raised" color="accent.highlight" fontSize="xs" fontWeight="bold">{index + 1}</Flex>
            <Stack spacing={inline ? 0 : 1} fontSize="sm">
              <Text fontWeight="semibold">{heading}</Text>
              <Text color="fg.secondary" lineHeight="1.45">{description}</Text>
            </Stack>
          </HStack>
        ))}
      </Stack>
      <Stack spacing={inline ? 2 : 3} pt={inline ? 3 : 4} borderTopWidth="1px" borderColor="border.subtle" color="fg.secondary">
        <HStack spacing={3}>
          <Flex w="22px" flexShrink={0} justify="center">
            <Icon aria-hidden boxSize={3.5} viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 16c0-3-4-3.5-4-8a7 7 0 0 1 14 0c0 4.5-4 5-4 8H9Zm0 3h6m-5 3h4" />
            </Icon>
          </Flex>
          <Text fontSize="xs">{createsSeed ? "Your first top up creates a seed phrase. Back it up to recover your Gas Tank." : "Your seed phrase controls your Gas Tank. Withdraw anytime."}</Text>
        </HStack>
        <HStack spacing={3}>
          <Flex w="22px" flexShrink={0} justify="center">
            <InfoOutlineIcon aria-hidden boxSize={3.5} color="accent.highlight" />
          </Flex>
          <Text fontSize="xs">Using the same Gas Tank for multiple addresses can link them on the blockchain.</Text>
        </HStack>
      </Stack>
    </Stack>
  );
}

function Line({ name, children }: { name: string; children: ReactNode }) {
  return <Flex align="center" justify="space-between" flexWrap="wrap" columnGap={2} rowGap={1} minH="30px">
    <Text {...label}>{name}</Text><Box ml="auto" maxW="100%" minW={0} overflowWrap="anywhere" fontSize="sm" fontWeight="medium" textAlign="right">{children}</Box>
  </Flex>;
}
export function Row({ title, sub, end, icon, click, showChevron }: {
  title: string; sub?: ReactNode; end?: ReactNode; icon?: ReactNode; click?: () => void; showChevron?: boolean;
}) {
  const body = <>
    {icon}<Box flex={1} minW={0} textAlign="left"><Text fontWeight="medium">{title}</Text>
    {sub && <Text color="fg.secondary" fontSize="xs" mt="2px">{sub}</Text>}</Box>
    {end}{click && <ChevronRightIcon className="row-chevron" boxSize={4} color="fg.secondary" opacity={showChevron ? 1 : 0} />}
  </>;
  const style = { alignItems: "center", px: 3, py: 2.5, gap: 2, fontSize: "sm", w: "full" };
  return click ? <Flex as="button" {...style} onClick={click} _hover={{bg:"surface.base", "& .row-chevron": { opacity: 1 }}}>{body}</Flex> : <Flex {...style}>{body}</Flex>;
}

export type Entry = {
  id: string | number;
  hash?: string;
  fee?: string;
  received?: string;
  payer?: ReactNode;
  sourceToken?: string;
  sourceLogo?: string | null;
  sourceChainId?: number;
  sourceHash?: string;
  destination?: ReactNode;
  delta: number;
  account: string;
  time: string;
  refund?: {hash:string; amount:string; symbol:string};
  refundHash?: string;
  outcome?: "Failed" | "Refunded" | "Refund reported";
  pending?: "bridge" | "swap" | "direct" | "verifying";
  gas?: { chainId: number; destinationHash?: string; network: string; icon: string; eth: string; baseGas?: string; refundUsdc?: string; fee: number };
  source?: string;
  withdrawn?: string;
};

function Outcome({ row }: { row: Entry }) {
  return <ActivityStatusLabel label={row.outcome!} tone={row.outcome === "Failed" ? "error" : "warning"} />;
}

function activityTitle(row: Entry) {
  return row.gas ? row.gas.network + " gas refill" : row.delta > 0 ? "Top up" : "Withdrawal";
}

function ActivityAmount({ row }: { row: Entry }) {
  if (row.outcome) return <Text as="span" color="fg.secondary">${Math.abs(row.delta).toFixed(2)}</Text>;
  const positive = row.delta > 0;
  return <Text as="span" color={row.pending ? "fg.secondary" : positive ? "status.success.emphasis" : "status.error.emphasis"}>
    {row.pending ? "≈ " : positive ? "+" : "−"}${Math.abs(row.delta).toFixed(2)}
  </Text>;
}

const pendingLabels = { bridge: "Bridging", swap: "Swapping", direct: "Pending", verifying: "Verifying broadcast" };

export function TransactionDetails({ row, tankName }: { row: Entry; tankName?: string }) {
  const { gas, delta, account, pending } = row;
  const amount = Math.abs(delta);
  if (delta < 0 && !gas) {
    const value = row.withdrawn ?? amount.toFixed(2);
    return <WithdrawalReceipt tankName={tankName} amount={value} recipient={row.destination ?? account}
      status={row.outcome ? "failed" : row.pending ? "pending" : "success"}
      txHash={row.hash}
      fee={row.fee} />;
  }
  const tank = <GasTankLabel name={tankName} />;
  const tx = gas ?? { chainId: 8453, network: "Base", destinationHash: row.hash };
  const refundChain = gas && row.refund ? gas.chainId : row.sourceChainId;
  const refundExplorer = refundChain && getChainConfig(refundChain).explorer;
  const sourceChain = row.sourceChainId ? getChainConfig(row.sourceChainId) : undefined;
  const sourceLogo = row.sourceChainId && isCanonicalUsdc(row.sourceChainId, row.sourceToken)
    ? USDC_LOGO_URL : row.sourceLogo;
  const explorer = tx && getChainConfig(tx.chainId).explorer;
  return <>
    <Stack align="center" spacing={2} py={4}>
      <Mark src={gas?.icon ?? tokens.usdc} size={36} />
      <HStack spacing={1} color="fg.secondary" fontSize="sm">
        <Text>{activityTitle(row)}</Text>
        {explorer && tx?.destinationHash && (
          <Link href={`${explorer}/tx/${tx.destinationHash}`} isExternal
            aria-label={`View transaction on ${tx.network} explorer`}
            display="inline-flex" alignItems="center" justifyContent="center"
            boxSize="24px" borderRadius="md" color="inherit" _hover={{ color: "fg.primary", bg: "surface.raised" }}>
            <ExternalLinkIcon boxSize="14px" />
          </Link>
        )}
      </HStack>
      <Text fontSize="32px" lineHeight="1.15" fontWeight="bold" letterSpacing="-1px">
        <ActivityAmount row={row} />
      </Text>
      {row.outcome ? <Outcome row={row} /> : <ActivityStatusLabel label={pending ? pendingLabels[pending] : "Confirmed"}
        tone={pending ? "info" : "success"} isPending={!!pending} />}
    </Stack>
    <Stack {...card} p={3} spacing={1}>
      <Line name="From">{gas ? tank : row.payer ?? account}</Line>
      <Line name="To">{gas ? row.destination ?? account : tank}</Line>
      {row.source && <Line name="Sent">{<TokenAmount value={row.source}
        logo={sourceLogo} nativeChainId={row.sourceToken === "native" ? row.sourceChainId : undefined} />}</Line>}
      {sourceChain?.explorer && row.sourceHash && row.sourceHash !== row.hash && /^0x[0-9a-f]{64}$/i.test(row.sourceHash) &&
        <Line name="Source transaction"><Link isExternal href={sourceChain.explorer + "/tx/" + row.sourceHash}
          display="inline-flex" alignItems="center" gap={1} verticalAlign="middle">
          <ChainIcon chainId={row.sourceChainId!} chainName={sourceChain.name} size="15px" />
          {sourceChain.name} <ExternalLinkIcon /></Link></Line>}
      {row.refund && <>
        <Line name="Returned">{row.refund.amount + " " + row.refund.symbol}</Line>
        <Line name="Returned to">{row.destination ?? account}</Line>
      </>}
      {refundExplorer && row.refundHash && /^0x[0-9a-f]{64}$/i.test(row.refundHash) &&
        <Line name="Refund transaction"><Link isExternal href={refundExplorer + "/tx/" + row.refundHash}>
          {getChainConfig(refundChain!).name} <ExternalLinkIcon /></Link></Line>}
      {row.outcome !== "Refunded" && row.outcome !== "Refund reported" &&
      <Line name={row.outcome ? "Requested" : pending ? "Estimated receipt" : "Received"}>
        {gas ? (
          <TokenAmount value={gas.eth + " " + (MAINNET_CHAIN_REGISTRY.find(c => c.chainId === gas.chainId)?.nativeCurrency.symbol ?? "native")}
            nativeChainId={gas.chainId} />
        ) :
          <TokenAmount value={(row.received ?? amount.toFixed(2)) + " USDC"} logo={USDC_LOGO_URL} />}
      </Line>}
    </Stack>
    {pending === "verifying" && <Text px={1} fontSize="sm" color="fg.secondary">
      The network hasn’t confirmed this transaction. Check the source transaction before retrying.
    </Text>}
    {row.outcome && !row.refund && <Text px={1} fontSize="sm" color="fg.secondary">
      {gas?.refundUsdc ? gas.refundUsdc + " USDC returned to Gas Tank." : row.outcome === "Refund reported" || row.outcome === "Refunded"
        ? "The bridge reported a refund. We couldn’t verify the return to your account yet."
        : gas ? "The refill was not delivered. Check the source transaction for details." : "This top up could not be confirmed. Check the transaction before trying again."}
    </Text>}
    {gas && <Stack {...card} p={3} spacing={1}>
      <Line name="Refill amount">${(amount - gas.fee - Number(gas.baseGas ?? 0)).toFixed(2)}</Line>
      {gas.baseGas && <Line name="Base gas">${gas.baseGas}</Line>}
      <Line name={gas.fee < 0 ? "Savings" : "Relay fee"}>${Math.abs(gas.fee).toFixed(3)}</Line>
      <Box pt={1} borderTopWidth="1px" borderColor="border.subtle">
        <Line name={pending || row.outcome ? "Quoted total" : "Total debited"}>{<TokenAmount value={Number(amount.toFixed(6)) + " USDC"} logo={USDC_LOGO_URL} />}</Line>
      </Box>
    </Stack>}
  </>;
}


export function TankOverview({ display, recent, start, select, canWithdraw, refill, disabled, showGuide, createsSeed }: {
  display: string; recent: Entry[]; start: (withdraw: boolean) => void; select: (id: Entry["id"]) => void;
  canWithdraw: boolean; showGuide?: boolean; createsSeed?: boolean; refill?: ReactNode; disabled?: boolean;
}) {
  return <>
      <Stack py={showGuide ? 1 : 3} spacing={showGuide ? 1 : 2} align="center">
        <Text fontSize={display.length > 11 ? "2xl" : "40px"} overflowWrap="anywhere" lineHeight="1.25" fontWeight="bold" letterSpacing="-1.5px">{display}</Text>
        <Text {...label} textAlign="center">Top up once, pay for gas across chains.</Text>
      </Stack>
      <Flex gap={3} sx={{"& > button":{flex:1,h:"44px"}}}>
        <Button variant="brand" leftIcon={<AddIcon boxSize={3}/>} isDisabled={disabled} onClick={()=>start(false)}>Top up</Button>
        <Button variant="secondary" leftIcon={<ArrowUpIcon boxSize={5}/>} isDisabled={!canWithdraw} onClick={()=>start(true)}>Withdraw</Button>
      </Flex>
      {refill}
      {showGuide && (
        <Box borderTopWidth="1px" borderColor="border.subtle" pt={2} sx={{ "@media (max-height: 570px)": { pt: 0 } }}>
          <GasTankGuide inline createsSeed={createsSeed} />
        </Box>
      )}
      {recent.length > 0 && (
        <Box>
          <Text {...label} mb={2}>Recent activity</Text>
          <Box {...card}>
            {recent.map(row => (
              <Row key={row.id} title={activityTitle(row)} icon={<Mark src={row.gas?.icon ?? tokens.usdc}/>}
                click={() => select(row.id)}
                sub={row.outcome ? <Outcome row={row} /> : row.pending ? (
                  <Box as="span" role="status">
                    <ActivityStatusLabel label={pendingLabels[row.pending]} tone="info" isPending />
                  </Box>
                ) : row.account + " · " + row.time}
                end={<ActivityAmount row={row} />}
              />
            ))}
          </Box>
        </Box>
      )}
  </>;
}
