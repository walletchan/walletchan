import { NetworkSelectorScreen, type NetworkSelectorOption } from "@/components/shared/NetworkSelector";

interface NetworkPickerProps {
  networks: readonly NetworkSelectorOption[];
  selectedChainId: number;
  onSelect: (chainId: number) => void;
  onBack: () => void;
}

export function NetworkPicker({
  networks,
  selectedChainId,
  onSelect,
  onBack,
}: NetworkPickerProps) {
  return (
    <NetworkSelectorScreen
      variant="transfer"
      title="Select send chain"
      networks={networks}
      selectedChainId={selectedChainId}
      onSelect={(chainId) => {
        if (chainId !== null) onSelect(chainId);
      }}
      onBack={onBack}
    />
  );
}
