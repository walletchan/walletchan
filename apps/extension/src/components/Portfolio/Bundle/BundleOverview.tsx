import { useCursorTooltip } from "./useCursorTooltip";
import type { OwnerIdentity } from "./ShareTooltip";
import { TokenDistribution } from "./TokenDistribution";
import { Fragment, useMemo, useState } from "react";
import { Box, Button, HStack, Text } from "@chakra-ui/react";
import { ChevronDownIcon, ChevronRightIcon } from "@chakra-ui/icons";
import type { Bundle } from "@/chrome/portfolio/bundles";
import { usePortfolioValueVisibility } from "@/app/home/usePortfolioValueVisibility";
import { DefiPositionRow, TokenIdentity } from "@/components/PortfolioHoldingRows";
import {
  ListItem,
  ListItemContent,
  ListItemDescription,
  ListItemTitle,
  ListSurface,
} from "@/components/ui";
import { getPortfolioTokenBalance, PORTFOLIO_DATA_PAGE_SIZE } from "@/components/tokenHoldingsUtils";
import { getChainConfig } from "@/constants/chainConfig";
import { formatTokenBalance } from "@/lib/tokenFormatUtils";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { truncateAddress } from "@/lib/addressUtils";
import PortfolioBalanceChart from "../PortfolioBalanceChart";
import { HoldingValue } from "../Holdings/HoldingValue";
import { useVisibleHoldingLogos } from "../Holdings/useVisibleHoldingLogos";
import type { AssetDisplayRow } from "../Holdings/types";
import { PortfolioFilters } from "../PortfolioFilters";
import { filterBundlePositions, filterBundleTokens, tokenKey } from "./model";
import type { BundleSession } from "./refresh";
import { useBundlePortfolio } from "./useBundlePortfolio";

interface Props {
  bundle: Bundle;
  attempt: number;
  refresh: () => void;
  session: BundleSession;
  ownerIdentity: OwnerIdentity;
}

export function BundleOverview({ bundle, session, ownerIdentity, attempt, refresh }: Props) {
  const { model, data, pending, failed, historyError } = useBundlePortfolio(bundle, session, attempt, refresh);
  const { hideValue, toggleHideValue } = usePortfolioValueVisibility();
  const [positions, setPositions] = useState(false);
  const [chainId, setChainId] = useState<number | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const tokenQuery = positions ? null : query;
  const positionQuery = positions ? query : null;
  const tokens = useMemo(() => filterBundleTokens(model, chainId, tokenQuery), [model, chainId, tokenQuery]);
  const defi = useMemo(() => filterBundlePositions(model, chainId, positionQuery), [model, chainId, positionQuery]);
  const [limit, setLimit] = useState(PORTFOLIO_DATA_PAGE_SIZE);
  const [expanded, setExpanded] = useState(new Set<string>());
  const rows = useMemo(
    () => (positions ? [] : tokens.rows.slice(0, limit)),
    [tokens, limit, positions],
  );
  const visiblePositions = useMemo(
    () => (positions ? defi.positions.slice(0, limit) : []),
    [defi, limit, positions],
  );
  const { item: hoveredPosition, bind, renderTooltip } = useCursorTooltip(visiblePositions);
  const logos = useMemo(() => visiblePositions.map((p) => p.position), [visiblePositions]);
  const resolveLogo = useVisibleHoldingLogos(rows, logos);
  const usd = (value: number) => formatUsd(value, { hide: hideValue });
  const amount = (value: number) => (hideValue ? null : formatTokenBalance(String(value)));
  const checked = bundle.addresses.length - pending;
  const count = positions ? defi.positions.length : tokens.rows.length;

  function renderRow(row: AssetDisplayRow, nested = false): JSX.Element {
    const unified = row.kind === "aggregate";
    const token = unified ? row.tokens[0] : row.token;
    const symbol = unified ? row.symbol : token.symbol;
    const key = unified ? row.symbol : tokenKey(token);
    const open = expanded.has(key);
    const chainName = getChainConfig(token.chainId).name;
    const chain = chainName === "Unknown" ? `Chain ${token.chainId}` : chainName;
    const owners = model.contributions.get(key) ?? [];
    const balance = unified
      ? row.tokens.reduce((sum, t) => sum + getPortfolioTokenBalance(t), 0)
      : getPortfolioTokenBalance(token);
    return (
      <Fragment key={key}>
        <ListItem
          interactive
          aria-expanded={open}
          pl={nested ? 7 : 3}
          density="compact"
          onClick={() => {
            const next = new Set(expanded);
            if (open) next.delete(key);
            else next.add(key);
            setExpanded(next);
          }}
        >
          <TokenIdentity unified={unified} token={token} chainName={chain} resolveLogo={resolveLogo} />
          <ListItemContent>
            <ListItemTitle>
              {nested ? chain : symbol} {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
            </ListItemTitle>
            <ListItemDescription>
              {unified
                ? `${row.tokens.length} chains`
                : nested
                  ? `${owners.length} ${owners.length === 1 ? "address" : "addresses"}`
                  : chain}
            </ListItemDescription>
          </ListItemContent>
          <HoldingValue value={usd(row.valueUsd)} amount={amount(balance)} symbol={symbol} />
        </ListItem>
        {open &&
          (unified
            ? row.tokens.map((t) => renderRow({ kind: "token", token: t, valueUsd: t.valueUsd }, true))
            : owners.map((owner) => (
                <ListItem key={owner.address} density="compact" bg="surface.sunken" pl={nested ? 10 : 6}>
                  {ownerIdentity(owner.address)}
                  <HoldingValue
                    value={usd(owner.valueUsd)}
                    amount={amount(owner.amount)}
                    symbol={symbol}
                  />
                </ListItem>
              )))}
      </Fragment>
    );
  }

  return (
    <>
      <Box>
        <PortfolioBalanceChart
          address={bundle.id}
          snapshots={bundle.history}
          totalValueUsd={model.total}
          loading={!!pending}
          hideValue={hideValue}
          onToggleHideValue={toggleHideValue}
          onRefresh={refresh}
          refreshTrigger={0}
        />
        <Box fontSize="xs" color="fg.secondary" mt={2} role="status" _empty={{ display: "none" }}>
          {pending ? (
            <Box>
              <HStack justify="space-between" mb={2}>
                <Text>Refreshing balances</Text>
                <Text sx={{ fontVariantNumeric: "tabular-nums" }}>
                  {checked} of {bundle.addresses.length} accounts
                </Text>
              </HStack>
              <Box
                role="progressbar"
                aria-label="Bundle balances checked"
                aria-valuemin={0}
                aria-valuemax={bundle.addresses.length}
                aria-valuenow={checked}
                h="5px"
                rounded="full"
                bg="border.default"
                overflow="hidden"
              >
                <Box
                  h="full"
                  bg="accent.highlight"
                  rounded="full"
                  w={`${(checked / bundle.addresses.length) * 100}%`}
                  transition="width 200ms ease-out"
                />
              </Box>
            </Box>
          ) : failed.length ? (
            <Text>
              {data.size < bundle.addresses.length ? "Incomplete balance" : "Showing cached balances"} ·
              Couldn’t refresh {failed.map(truncateAddress).join(", ")}.{" "}
              <Button variant="link" size="xs" onClick={refresh}>
                Retry
              </Button>
            </Text>
          ) : historyError ? (
            <Text>Couldn’t save chart history.</Text>
          ) : null}
        </Box>
      </Box>
      {!hideValue && model.tokenTotal > 0 && (
        <TokenDistribution model={model} ownerIdentity={ownerIdentity} />
      )}
      <HStack>
        {["Tokens", "Positions"].map((label, index) => (
          <Button
            key={label}
            flex={1}
            size="sm"
            minW={0}
            px={1}
            variant={positions === !!index ? "solid" : "ghost"}
            aria-pressed={positions === !!index}
            onClick={() => {
              if (positions !== !!index) setQuery(null);
              setPositions(!!index);
              setLimit(PORTFOLIO_DATA_PAGE_SIZE);
            }}
          >
            {label}{" "}
            {data.size > 0 && !hideValue && (
              <Text as="span" ml={1} isTruncated>
                {usd(index ? defi.positionTotal : tokens.tokenTotal)}
              </Text>
            )}
          </Button>
        ))}
      </HStack>
      <PortfolioFilters
        filterChainId={chainId}
        chainTotals={hideValue ? undefined : model.chainTotals}
        onSelect={(id) => {
          setChainId(id);
          setLimit(PORTFOLIO_DATA_PAGE_SIZE);
        }}
        search={positions ? "positions" : "assets"}
        query={query}
        onQuery={(value) => {
          setQuery(value);
          setLimit(PORTFOLIO_DATA_PAGE_SIZE);
        }}
      />
      {count > 0 ? (
        <ListSurface>
          {rows.map((row) => renderRow(row))}
          {visiblePositions.map(({ address, position }, i) => (
            <DefiPositionRow
              key={address + i}
              rowProps={bind(i)}
              position={position}
              hideValue={hideValue}
              formatUsd={usd}
              resolveLogo={resolveLogo}
            />
          ))}
        </ListSurface>
      ) : (
        !pending &&
        data.size > 0 && (
          <Text textAlign="center" color="fg.secondary">
            No {positions ? "positions" : "tokens"} found
          </Text>
        )
      )}
      {hoveredPosition &&
        renderTooltip(
          <HStack px={3} py={2}>
            {ownerIdentity(hoveredPosition.address)}
          </HStack>,
          224,
        )}
      {limit < count && (
        <Button variant="outline" onClick={() => setLimit(limit + PORTFOLIO_DATA_PAGE_SIZE)}>
          Show more
        </Button>
      )}
      {!positions && tokens.omitted > 0 && (
        <Text fontSize="sm">Other tokens included in total · {usd(tokens.omitted)}</Text>
      )}
    </>
  );
}
