import { useEffect, useState } from "react";
import { CheckCircleIcon, ExternalLinkIcon, WarningTwoIcon } from "@chakra-ui/icons";
import { Badge, Box, Grid, HStack, Link, Spinner, Text, VStack } from "@chakra-ui/react";
import { getAddress } from "viem";
import type { RescueRecord } from "@/chrome/rescue/policy";
import { request, submissionMessage, type RescueOutcome } from "./rescueRequests";
import { getChainConfig } from "@/constants/chainRegistry";
import { ListSurface } from "@/components/ui";
import ChainIcon from "../ChainIcon";
import { AddressContactAvatar } from "../shared/AddressContactAvatar";
import { CopyButton } from "../CopyButton";

export function Identity({ label, address, chainId = 1, compromised }: {
  label: string;
  address: string;
  chainId?: number;
  compromised?: boolean;
}) {
  const value = getAddress(address);
  return (
    <HStack spacing={3} minW={0}>
      <AddressContactAvatar address={value} avatar={null} size={32} />
      <Box flex={1} minW={0}>
        <HStack spacing={2} flexWrap="wrap">
          <Text fontSize="xs" fontWeight="600" color="fg.secondary">{label}</Text>
          {compromised && (
            <Badge variant="warning" rounded="full" textTransform="none" fontSize="xs">
              Compromised
            </Badge>
          )}
        </HStack>
        <Link
          fontSize="sm"
          fontFamily="mono"
          overflowWrap="anywhere"
          isExternal
          href={getChainConfig(chainId).explorer + "/address/" + value}
        >
          {value.slice(0, 22)}
          <wbr />
          {value.slice(22)}
        </Link>
      </Box>
      <CopyButton value={value} label={"Copy " + label} />
    </HStack>
  );
}

function ChainHeading({ chainId }: { chainId: number }) {
  return (
    <HStack minW={0}>
      <ChainIcon chainId={chainId} size="20px" withChip />
      <Text as="h2" fontWeight="600">{getChainConfig(chainId).name}</Text>
    </HStack>
  );
}

export function Results({ results, sourceId }: { results: RescueOutcome[]; sourceId: string }) {
  const grouped = results.length > 1;
  return (
    <VStack align="stretch" spacing={4}>
      {results.map((result) => "error" in result ? (
        <VStack key={result.chainId} align="stretch" spacing={2}>
          <ChainHeading chainId={result.chainId} />
          <Text color="status.error.emphasis" role="alert" fontSize="sm">{result.error}</Text>
        </VStack>
      ) : (
        <Result key={result.chainId} {...result} sourceId={sourceId} grouped={grouped} />
      ))}
    </VStack>
  );
}

function Result({ record, sourceId, accepted, grouped }: {
  record: RescueRecord;
  sourceId: string;
  accepted: boolean;
  grouped: boolean;
}) {
  const [status, setStatus] = useState(accepted ? submissionMessage(record) : "Checking inclusion");
  useEffect(() => {
    let active = true;
    let timer: number;
    async function refresh() {
      try {
        const result = await request<{ status: string }>({
          type: "rescueStatus",
          accountId: sourceId,
          chainId: record.chainId,
          hash: record.hash,
        });
        if (!active) return;
        setStatus(result.status);
        if (!["Awaiting inclusion", "Included · verifying receipt", "Inclusion unverified · checking again…"].includes(result.status)) return;
      } catch {
        if (active) setStatus("Could not verify inclusion. Checking again…");
      }
      if (active) timer = window.setTimeout(refresh, 12000);
    }
    void refresh();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [sourceId, record.chainId, record.hash]);
  const received = status === "Assets received";
  const pending = [
    submissionMessage(record),
    "Checking inclusion",
    "Inclusion unverified · checking again…",
    "Awaiting inclusion",
    "Included · verifying receipt",
    "Could not verify inclusion. Checking again…",
  ].includes(status);
  return (
    <VStack align="stretch" spacing={2} sx={{ containerType: "inline-size" }}>
      <Grid role="status" alignItems="center" gap={2}
        templateColumns="fit-content(40%) minmax(0, 1fr) fit-content(55%)">
        <ChainHeading chainId={record.chainId} />
        {pending && record.relay !== "public" && (
          <Text gridColumn="2" gridRow="1" textAlign="center" fontSize="sm" color="fg.secondary"
            sx={{ "@container (max-width: 499px)": { gridColumn: "1 / -1", gridRow: 2 } }}>
            Relay deadline · block {record.maxBlock}
          </Text>
        )}
        <HStack gridColumn="3" gridRow="1" justifySelf="end" minW={0}>
          {received ? (
            <CheckCircleIcon color="status.success.emphasis" boxSize={4} />
          ) : pending ? (
            <Spinner size="sm" color="accent.secondary" thickness="3px" flexShrink={0} />
          ) : (
            <WarningTwoIcon color="status.warning.emphasis" boxSize={4} />
          )}
          <Text fontWeight="600" fontSize="sm" textAlign="right">{status}</Text>
        </HStack>
      </Grid>
      {!accepted && !received && (
        <Text color="status.warning.emphasis" fontSize="sm" role="status">
          Submission uncertain. Check the transaction before retrying.
        </Text>
      )}
      <ListSurface as="div">
        {!grouped && record.assets.length > 0 && (
          <Box p={3} borderBottomWidth="1px" borderColor="border.subtle">
            <Identity chainId={record.chainId} label="Recipient" address={record.recipient} />
          </Box>
        )}
        {!grouped && (
          <Box p={3}>
            <Identity chainId={record.chainId} label="Gas payer" address={record.payer} />
          </Box>
        )}
        <HStack px={3} py={2} borderTopWidth="1px" borderColor="border.subtle" fontSize="sm">
          <Text flex={1} color="fg.secondary">
            Transaction
          </Text>
          <Link
            isExternal
            href={getChainConfig(record.chainId).explorer + "/tx/" + record.hash}
            title={record.hash}
            fontFamily="mono"
            color="accent.secondary"
          >
            {record.hash.slice(0, 8)}…{record.hash.slice(-6)} <ExternalLinkIcon />
          </Link>
          <CopyButton value={record.hash} label="Copy transaction hash" />
        </HStack>
      </ListSurface>
    </VStack>
  );
}
