import { Text } from "@chakra-ui/react";
import { type Ref, useEffect, useMemo, useRef, useState } from "react";
import { getAddress, isAddress, type Address } from "viem";
import type { Account } from "@/chrome/types";
import { useNetworks } from "@/contexts/NetworksContext";
import { isResolvableName, resolveNameToAddress } from "@/lib/ensUtils";
import { getResolvedChainById } from "@/lib/chains";
import { FullScreenPickerLayer } from "../FullScreenPickerLayer";
import { useTransferRecipient } from "../Transfer/hooks/useTransferRecipient";
import { useSendRecipientSafety } from "../Transfer/hooks/useSendRecipientSafety";
import { EnsRecipientHistoryNotice } from "../Transfer/EnsRecipientHistoryNotice";
import { RecipientChainNotice } from "../Transfer/RecipientChainNotice";
import { TransferRecipientPicker } from "../Transfer/RecipientPicker";
import { RecipientSafetyNotice } from "../Transfer/RecipientSafetyNotice";
import { RecipientIdentity, RecipientSection } from "../Transfer/RecipientSection";

export function useRescueDestination(
  accounts: Account[],
  source: Account | undefined,
  chainId: number,
  busy: boolean,
  options: { networks: number[]; pendingChains?: number[]; changeChain: (id: number) => void } |
    { inputRef: Ref<HTMLInputElement> },
) {
  const guided = "networks" in options ? options : undefined;
  const pendingChains = guided?.pendingChains;
  const afterScan = !!pendingChains;
  const { networksInfo } = useNetworks();
  const excluded = useMemo(
    () =>
      new Set(
        accounts
          .filter((a) => a.compromised || a.address.toLowerCase() === source?.address.toLowerCase())
          .map((a) => a.address.toLowerCase()),
      ),
    [accounts, source],
  );
  const fromAddress = source?.address ?? "";
  const lastRecipient = savedRecipient(source);
  const state = useTransferRecipient({
    initialRecipient: guided ? undefined : lastRecipient,
    accounts,
    fromAddress,
    chainId,
    excludedAccountAddresses: excluded,
    allowInteroperableNames: true,
    deferContractCheck: true,
  });
  const { recipient, resolvedAddress, isRecipientPickerOpen } = state;
  const resolved = state.matchesNetwork && !state.isResolving && state.isValid ? resolvedAddress : null;
  const address = resolved && isAddress(resolved) ? getAddress(resolved) : null;
  const safety = useSendRecipientSafety({ recipient, resolvedAddress: address, fromAddress, chainId });
  // ENS coin records can differ by chain. A network change after Scan must
  // never silently substitute another account for the reviewed destination.
  const [scanned, setScanned] = useState<Address>();
  const mismatch = state.networkMismatch || (state.expectedChainId !== null &&
    pendingChains?.some((id) => id !== state.expectedChainId));
  const changed = afterScan && scanned !== address;
  const blocked = address && (BigInt(address) <= 0xffffn || excluded.has(address.toLowerCase()));
  const chooser = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isRecipientPickerOpen) return;
    const trigger = chooser.current;
    return () => {
      requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
    };
  }, [isRecipientPickerOpen]);

  function savedRecipient(account?: Account) {
    const last = account?.compromised && account.rescueLastRecipient;
    return last && isAddress(last) && BigInt(last) > 0xffffn && last.toLowerCase() !== account.address.toLowerCase() &&
      !accounts.some((a) => a.compromised && a.address.toLowerCase() === last.toLowerCase())
      ? last : undefined;
  }
  const explorerUrl = getResolvedChainById(chainId, networksInfo)?.explorer ?? "";
  const field = (
    <>
      <RecipientSection
        label={guided ? "Send assets to" : "Recipient"}
        lastRecipient={lastRecipient}
        chooserPlacement="field"
        chooserRef={chooser}
        compact={!guided}
        inputRef={"inputRef" in options ? options.inputRef : undefined}
        recipientState={state}
        deferContractCheck
        explorerUrl={explorerUrl}
        hasPoisoningWarning={!!safety.match}
      />
      {isRecipientPickerOpen && (
        <FullScreenPickerLayer
          onKeyDown={(event) => {
            if (event.key === "Escape" && event.currentTarget.contains(event.target as Node)) {
              event.stopPropagation();
              state.closeRecipientPicker();
            }
          }}
        >
          <TransferRecipientPicker recipientState={state} focusSearch />
        </FullScreenPickerLayer>
      )}
    </>
  );
  const notice =
    mismatch && !guided ? (
      <Text role="alert" fontSize="sm" color="status.warning.emphasis">Choose a recipient on the request network.</Text>
    ) : mismatch && afterScan ? (
      <Text role="alert" fontSize="sm" color="status.warning.emphasis">
        Recipient chain mismatch. Select assets on the recipient’s network or go back to change the address.
      </Text>
    ) : guided && state.networkMismatch && state.expectedChainId !== null ? (
      <RecipientChainNotice
        expectedChainId={state.expectedChainId}
        networksInfo={networksInfo}
        selectableChainIds={new Set(guided.networks)}
        isDisabled={busy}
        onSwitch={guided.changeChain}
      />
    ) : blocked ? (
      <Text role="alert" fontSize="sm" color="status.error.emphasis">
        Choose a different recipient address.
      </Text>
    ) : resolved && !address ? (
      <Text role="alert" fontSize="sm" color="status.error.emphasis">
        Check the address checksum.
      </Text>
    ) : changed ? (
      <Text role="status" fontSize="sm" color="status.warning.emphasis">
        {state.isResolving
          ? "Resolving recipient…"
          : address
            ? "This name resolves to a different address on this network. Go back to confirm it."
            : "Couldn’t resolve this recipient on this network. Go back to check it."}
      </Text>
    ) : address ? (
      <>
        {!state.isXns && !afterScan && (
          <EnsRecipientHistoryNotice
            recipient={state.interoperableName?.isEnsName ? state.interoperableName.addressOrName : recipient}
            address={address}
            chainId={chainId}
          />
        )}
        <RecipientSafetyNotice safety={safety} address={address} />
      </>
    ) : null;
  return {
    field,
    identity: !guided && <RecipientIdentity recipientState={state} explorerUrl={explorerUrl} chooserPlacement="field" />,
    notice,
    address: !blocked && !changed && !mismatch && safety.canProceed ? address : null,
    // The field covers the first network. Check every additional ENS coin
    // record against the same pinned destination before requesting its quote.
    async checkNetwork(id: number) {
      if (id === chainId || state.isXns || state.interoperableName || !isResolvableName(recipient)) return;
      const target = await resolveNameToAddress(recipient, id).catch(() => null);
      if (!target || getAddress(target) !== scanned)
        throw Error("This name does not resolve to the same address. Check the recipient.");
    },
    pin: setScanned,
    reset: (nextSource?: Account) => {
      setScanned(undefined);
      state.setRecipient(savedRecipient(nextSource) ?? "");
    },
  };
}
