import { useLayoutEffect, useMemo, useState, type ReactNode, type Ref } from "react";
import { Box, Button, Checkbox, Flex, FormControl, FormLabel, HStack, Input, Select, Text, VStack } from "@chakra-ui/react";
import { getAddress, isAddress, zeroAddress } from "viem";
import type { Account } from "@/chrome/types";
import type { SimulationResult } from "@/chrome/txSimulation";
import type { Forward } from "@/chrome/rescue/sponsoredTypes";
import { SimulationObserver } from "../AssetChanges/useAssetChangesSimulation";
import { assetId } from "@/chrome/rescue/policy";
import type { Holding } from "@/chrome/rescue/envelope";
import { ForwardAssetRow } from "./ForwardAssetRow";
import { isUint256 } from "./nftIndex";
import { incomingClaims, selectedClaims, type ClaimEdits } from "./claimAmounts";
import { nativeSymbol } from "./useRescueRoute";
import { useClaimAmount } from "./useClaimAmount";
import { useRescueDestination } from "./useRescueDestination";
import { AddressInput } from "./AddressInput";
import { RescueFields } from "./RescueFields";

// Only "off" permits a review with no appended transfers.
export type ClaimDraft = "pending" | "recipient" | "off" | Forward;

type Props = {
  inputRef: Ref<HTMLInputElement>;
  chainId: number;
  source: Account;
  accounts?: Account[];
  busy: boolean;
  children: ReactNode;
  onChange: (draft: ClaimDraft) => void;
};

export function ForwardClaim({ children, accounts, ...props }: Props) {
  const [result, observe] = useState<SimulationResult | null>(null);
  return (
    <VStack align="stretch" spacing={3}>
      <SimulationObserver.Provider value={observe}>{children}</SimulationObserver.Provider>
      {accounts && (
        <ForwardFields {...props} accounts={accounts} result={result} pending={!!children && result === null} />
      )}
    </VStack>
  );
}

function ForwardFields({ chainId, source, accounts, busy, inputRef, onChange, result, pending }:
  Omit<Props, "children"> & { accounts: Account[]; result: SimulationResult | null; pending: boolean }) {
  const claims = useMemo(() => incomingClaims(result), [result]);
  const detected = claims.length > 0;
  const [enabled, setEnabled] = useState<boolean>();
  const active = enabled ?? detected;
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState<ClaimEdits>({});
  const [contract, setContract] = useState("");
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState<Holding["kind"]>("erc20");
  const [tokenId, setTokenId] = useState("");
  const nft = kind === "erc721" || kind === "erc1155";
  const symbol = nativeSymbol(chainId);
  const token = kind === "native" ? zeroAddress : contract;
  const manual = useClaimAmount(chainId, active && !detected && !nft ? token : "", amount, symbol);
  const raw = kind === "erc721" ? "1" : kind === "erc1155" ? amount : manual.raw;
  const id = nft ? tokenId : "0";
  const destination = useRescueDestination(accounts, source, chainId, busy, { inputRef });
  const recipient = destination.address;
  const selected = useMemo(() => selectedClaims(claims, edits)?.map((asset) => {
    if (asset.kind !== "erc20") return asset;
    const estimate = claims.find((claim) => claim.key === assetId(asset))?.change;
    return { ...asset, symbol: estimate?.symbol, decimals: estimate?.decimals };
  }), [claims, edits]);
  const count = claims.reduce((n, { key, asset }) =>
    n + (edits[key]?.excluded ? 0n : asset.kind === "erc721" ? BigInt(asset.amount) : 1n), 0n);
  const missingIds = claims.some(({ asset }) => !asset.id);
  const showAmounts = editing || claims.length > 10 || missingIds;
  const needsId = claims.some(({ key, asset }) => !asset.id && !edits[key]?.excluded && !edits[key]?.ids?.trim());
  const invalid = detected && (!selected?.length || count > 10n);

  // Publish the exact visible draft before the footer can accept another click.
  useLayoutEffect(() => {
    if (pending) return onChange("pending");
    if (!active) return onChange("off");
    if (invalid || !selected) return onChange("pending");
    if (detected) return onChange(recipient ? { recipient, assets: selected } : "recipient");
    if (!recipient || !isUint256(raw) || raw === "0" || !isUint256(id) ||
        !isAddress(token) || (kind !== "native" && token === zeroAddress))
      return onChange("pending");
    onChange({ recipient, assets: [{ kind, id, token: getAddress(token), amount: raw }] });
  }, [pending, active, recipient, invalid, detected, selected, raw, id, token, kind, onChange]);

  if (pending) return null;
  return (
    <RescueFields busy={busy}>
      <VStack align="stretch" spacing={2} bg="surface.raised" rounded="lg"
        px={3} pt={1.5} pb={active || detected ? 3 : 1.5}>
        {active && detected && (claims.length > 1 || claims[0].asset.kind !== "erc721" || missingIds) && (
          <Button size="sm" variant="ghost" alignSelf="flex-end" h="32px" minH="32px"
            px={2} mr={-2} mb={-2} color="accent.secondary"
            aria-label={showAmounts ? "Reset amounts" : "Edit amounts"}
            onClick={() => { setEditing(!showAmounts); setEdits({}); }}>
            {showAmounts ? "Reset" : "Edit"}
          </Button>
        )}
        <Flex align="center" justify="space-between" gap={2} minH="34px">
          <Checkbox variant="commitment" isChecked={active} onChange={(e) => setEnabled(e.target.checked)}>
            <Text fontSize="sm" fontWeight="600" sx={{ textWrap: "balance" }}>
              Forward received tokens{active && " to"}
            </Text>
          </Checkbox>
          {active && (
            <Flex align="center" justify="flex-end" gap={1} flexShrink={0} maxW="54%">
              {destination.identity}
            </Flex>
          )}
        </Flex>
        {!active && detected && (
          <Text color="status.warning.emphasis" fontSize="xs" role="status">
            Received tokens will stay in the compromised account.
          </Text>
        )}
        {active && <>
          <Box>{destination.field}</Box>
          {destination.notice}
          {showAmounts && claims.map((claim) => (
            <ForwardAssetRow key={claim.key} chainId={chainId} claim={claim} multiple={claims.length > 1}
              edit={edits[claim.key]} update={(patch) => setEdits((prev) => ({
                ...prev, [claim.key]: { ...prev[claim.key], ...patch },
              }))} />
          ))}
          {invalid && (needsId && count <= 10n ? (
            <Text fontSize="xs" color="fg.secondary">Enter the token IDs missing from the estimate.</Text>
          ) : (
            <Text fontSize="xs" color="status.error.emphasis" role="alert">
              {count > 10n || !count ? "Select 1–10 assets to forward." : missingIds
                ? "Check the token IDs and amounts." : "Enter a valid amount for each selected asset."}
            </Text>
          ))}
          {!detected && (
            <VStack align="stretch" spacing={2}>
              <HStack align="start">
                <FormControl maxW="128px">
                  <FormLabel>Asset type</FormLabel>
                  <Select value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setAmount(""); setTokenId(""); setContract(""); }}>
                    <option value="erc20">ERC-20</option>
                    <option value="native">{symbol}</option>
                    <option value="erc721">ERC-721</option>
                    <option value="erc1155">ERC-1155</option>
                  </Select>
                </FormControl>
                {nft ? (
                  <FormControl minW={0}>
                    <FormLabel>Token ID</FormLabel>
                    <Input inputMode="numeric" placeholder="0" value={tokenId}
                      onChange={(e) => setTokenId(e.target.value.trim())} />
                  </FormControl>
                ) : (
                  <FormControl minW={0}>
                    <FormLabel overflowWrap="anywhere">{manual.label ? "Amount in " + manual.label : "Amount"}</FormLabel>
                    <Input isDisabled={!manual.label} inputMode="decimal" placeholder="0.0"
                      value={amount} onChange={(e) => setAmount(e.target.value.trim())} />
                  </FormControl>
                )}
              </HStack>
              {kind === "erc1155" && (
                <FormControl>
                  <FormLabel>Quantity</FormLabel>
                  <Input inputMode="numeric" placeholder="1" value={amount}
                    onChange={(e) => setAmount(e.target.value.trim())} />
                </FormControl>
              )}
              {kind !== "native" && (
                <FormControl>
                  <FormLabel>Token contract</FormLabel>
                  <AddressInput draft={contract} address={isAddress(contract) ? getAddress(contract) : undefined}
                    chainId={chainId} contextLabel="token contract"
                    onChange={(v) => { setContract(v); if (!nft) setAmount(""); }} />
                </FormControl>
              )}
            </VStack>
          )}
          <Text fontSize="xs" color="fg.secondary">
            Shortfalls revert. Surplus stays exposed.
          </Text>
        </>}
      </VStack>
    </RescueFields>
  );
}
