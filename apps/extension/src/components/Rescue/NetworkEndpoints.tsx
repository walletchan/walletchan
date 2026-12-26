import { PRIVATE_SWAP_RPCS } from "@/constants/externalUrls";
import { useState } from "react";
import { LockIcon, WarningTwoIcon } from "@chakra-ui/icons";
import { Button, HStack, Tab, TabList, Tabs, Text, VStack, useModalContext } from "@chakra-ui/react";
import { defaultRescueRelay, privateRescueEndpoint, rescueRelayLabel } from "@/chrome/rescue/capabilities";
import { RpcEndpointManager } from "@/components/Settings/RpcEndpointManager";
import { useEditChainRpcEndpoints } from "@/components/Settings/useEditChainRpcEndpoints";
import type { ResolvedChain } from "@/lib/chains";

type Props = { swap?: boolean; chain: ResolvedChain; onSaved: () => void };

export function NetworkEndpoints({ chain, onSaved, swap }: Props) {
  const selectable = defaultRescueRelay(chain.chainId) !== "public";
  const [custom, setCustom] = useState(selectable && !!(swap ? chain.swapUseRpc : chain.rescueUseRpc));
  return (
    <VStack align="stretch" spacing={4}>
      {selectable && (
        <Tabs isFitted index={custom ? 1 : 0} onChange={(index) => setCustom(index === 1)} variant="unstyled">
          <TabList aria-label="Transaction submission" bg="surface.sunken" p={1} gap={1} rounded="lg">
            {["Private Mempool", "Custom RPC"].map((label) => (
              <Tab
                key={label}
                minH="36px"
                px={1}
                fontSize="sm"
                fontWeight="600"
                rounded="md"
                color="fg.secondary"
                _selected={{ bg: "surface.raisedHover", color: "fg.primary" }}
              >
                {label}
              </Tab>
            ))}
          </TabList>
        </Tabs>
      )}
      <EndpointForm swap={swap} key={String(custom)} chain={chain} onSaved={onSaved} custom={custom} />
    </VStack>
  );
}

function EndpointForm({ chain, custom, onSaved, swap }: Props & { custom: boolean }) {
  // Keep the menu inside the drawer's focus scope and outside its scrollable body.
  const { dialogRef } = useModalContext();
  const relay = defaultRescueRelay(chain.chainId);
  const selectable = relay !== "public";
  const privateRoute = selectable && !custom;
  // A wallet-wide read endpoint is not consent to submit rescues there.
  const [url, setUrl] = useState(custom && !swap && !chain.rescueUseRpc ? "" : chain.rpcUrl);
  const [edited, setEdited] = useState(false);
  const { rpcEndpoints, isHistoryLoading, persistence, select, add, update, remove } = useEditChainRpcEndpoints({
    isCustom: false,
    deferSave: selectable,
    chainName: chain.name,
    chainId: chain.chainId,
    currentRpcUrl: chain.rpcUrl,
    selectedRpcUrl: url,
    onSelectedRpcChange: setUrl,
    onSelectionReset: () => {
      setEdited(true);
      persistence.clearWarning();
    },
  });
  const active = rpcEndpoints.find((endpoint) => endpoint.url === url);
  const changed = edited || custom !== !!(swap ? chain.swapUseRpc : chain.rescueUseRpc);
  const loading = isHistoryLoading || persistence.isSaving;
  async function save() {
    const saved = persistence.requiresConfirmation
      ? await persistence.forceSave()
      : await persistence.persist({
          rpcUrl: url,
          endpoints: rpcEndpoints,
          [swap ? "swapSubmission" : "rescueSubmission"]: custom ? "rpc" : "private",
        });
    if (saved) onSaved();
  }
  return (
    <VStack align="stretch" spacing={4}>
      {privateRoute && (
        <VStack align="stretch" spacing={1}>
          <HStack spacing={1.5} color="status.success.fg">
            <LockIcon aria-hidden boxSize={3.5} />
            <Text fontWeight="600" fontSize="sm">{rescueRelayLabel(relay)}</Text>
          </HStack>
          <Text fontSize="sm" fontFamily="mono" overflowWrap="anywhere">
            {swap ? PRIVATE_SWAP_RPCS[chain.chainId] : privateRescueEndpoint(chain.chainId)}
          </Text>
          <Text color="fg.secondary" fontSize="sm">Transactions bypass the public mempool.</Text>
        </VStack>
      )}
      <RpcEndpointManager
        menuContainerRef={dialogRef}
        label={privateRoute ? "Read RPC" : "RPC for reads and transactions"}
        currentUrl={chain.rpcUrl}
        selectedUrl={url}
        endpoints={rpcEndpoints}
        isLoading={loading}
        onSelect={select}
        onAdd={add}
        onUpdate={update}
        onRemove={(removed, next) => remove(removed, custom ? "" : next)}
      >
        {selectable ? (
          <VStack align="stretch" spacing={3} mt={3}>
            {custom && (
              <HStack color="status.warning.emphasis" spacing={2}>
                <WarningTwoIcon aria-hidden boxSize={4} />
                <Text fontSize="sm">This bypasses {rescueRelayLabel(relay)}. {swap ? "Bots may see and front-run your swap." : "Bots may see your transaction and move funds first."}</Text>
              </HStack>
            )}
            {changed && (
              <Button
                variant="brand"
                isLoading={persistence.isSaving}
                isDisabled={loading || !active || !!active.allowImpersonatedTransactions}
                onClick={() => void save()}
              >
                {persistence.requiresConfirmation ? "Use anyway" : "Save"}
              </Button>
            )}
          </VStack>
        ) : undefined}
      </RpcEndpointManager>
      {persistence.warning ? (
        <VStack align="stretch">
          <Text role="alert" fontSize="sm" color="status.warning.emphasis">{persistence.warning}</Text>
          {!selectable && persistence.requiresConfirmation && (
            <Button variant="secondary" onClick={() => void persistence.forceSave()}>Use anyway</Button>
          )}
        </VStack>
      ) : active?.allowImpersonatedTransactions ? (
        <Text role="alert" color="status.warning.emphasis" fontSize="sm">
          Choose an endpoint without impersonation for {swap ? "swaps" : "rescue"}.
        </Text>
      ) : null}
    </VStack>
  );
}
