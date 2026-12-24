import WalletConnectLogoIcon from "./WalletConnectLogoIcon";
import { shellBrand } from "@/components/KeycardShell/brand";
import { HardwareWalletLogo } from "@/components/HardwareWallet/HardwareWalletLogo";
import { GridPlusLogo } from "@/components/GridPlus/GridPlusLogo";
import { KEYCARD_SHELL_BUILD_ENABLED, GRIDPLUS_BUILD_ENABLED } from "@/app/buildFeatures";
import {
  Button,
  Flex,
  Image,
  SimpleGrid,
  Text,
  VStack,
} from "@chakra-ui/react";
import {
  EyeIcon,
  KeyIcon,
  SeedIcon,
  SafeIcon,
} from "@/components/shared/AccountTypeIcons";
import { LedgerLogo } from "@/components/Ledger/LedgerLogo";
import { TrezorLogo } from "@/components/Trezor/TrezorLogo";
import { TREZOR_BUILD_ENABLED } from "@/app/buildFeatures";

export type AccountType =
  | "walletConnect"
  | "bankr"
  | "privateKey"
  | "seedPhrase"
  | "ledger" | "keycardShell"
  | "trezor" | "gridplus"
  | "impersonator"
  | "safe"
  | "safeBunker";

interface AddAccountTypeGridProps {
  hasBankrAccount: boolean;
  onSelect: (type: AccountType) => void;
}

const accountTypes = [
  {
    type: "seedPhrase" as const,
    title: "Seed phrase",
    icon: SeedIcon,
    iconBg: "status.info.bg",
    iconColor: "status.info.fg",
  },
  {
    type: "privateKey" as const,
    title: "Private key",
    icon: KeyIcon,
    iconBg: "status.warning.bg",
    iconColor: "status.warning.fg",
  },
  {
    type: "impersonator" as const,
    title: "View-only",
    icon: EyeIcon,
    iconBg: "status.success.bg",
    iconColor: "status.success.fg",
  },
  {
    type: "ledger" as const,
    title: "Ledger",
    icon: null,
    iconBg: "surface.sunken",
    iconColor: "fg.primary",
  },
  {
    type: "trezor" as const,
    title: "Trezor",
    icon: null,
    iconBg: "surface.sunken",
    iconColor: "fg.primary",
  },
  { type: "keycardShell" as const, title: "Keycard Shell", icon: null, iconBg: "surface.sunken", iconColor: "fg.primary" },
  { type: "gridplus" as const, title: "Gridplus", icon: null, iconBg: "surface.sunken", iconColor: "fg.primary" },
  {
    type: "safe" as const,
    title: "Safe",
    icon: SafeIcon,
    iconBg: "status.success.bg",
    iconColor: "status.success.fg",
  },
  {
    type: "safeBunker" as const,
    title: "Safe Bunker",
    description: "with automatic owner rotation",
    icon: SafeIcon,
    iconBg: "surface.raised",
    iconColor: "accent.highlight",
  },
  {
    type: "bankr" as const,
    title: "Bankr API",
    icon: null,
    iconBg: "transparent",
    iconColor: "fg.primary",
  },
  {
    type: "walletConnect" as const,
    title: "WalletConnect",
    icon: WalletConnectLogoIcon,
    iconBg: "status.info.bg",
    iconColor: "status.info.fg",
  },
];

export function AddAccountTypeGrid({
  hasBankrAccount,
  onSelect,
}: AddAccountTypeGridProps) {
  const ledgerUnavailable =
    typeof navigator === "undefined" || !("hid" in navigator);
  const trezorUnavailable =
    typeof chrome === "undefined" ||
    !chrome.offscreen ||
    !chrome.runtime?.getContexts;
  return (
    <SimpleGrid columns={2} spacing={3}>
      {accountTypes
        .filter(({ type }) => (type !== "trezor" || TREZOR_BUILD_ENABLED) && (type !== "gridplus" || GRIDPLUS_BUILD_ENABLED) && (type !== "keycardShell" || KEYCARD_SHELL_BUILD_ENABLED))
        .map(
        ({
          type,
          title,
          icon: TypeIcon,
          iconBg,
          iconColor,
        }) => {
        const isDisabled =
          (type === "bankr" && hasBankrAccount) ||
          (type === "ledger" && ledgerUnavailable) ||
          (type === "trezor" && trezorUnavailable);

        return (
          <Button
            key={type}
            variant="secondary"
            minH={0}
            h="auto"
            p={4}
            alignItems="stretch"
            justifyContent="space-between"
            whiteSpace="normal"
            textAlign="left"
            isDisabled={isDisabled}
            onClick={() => onSelect(type)}
            _hover={{
              bg: "surface.raisedHover",
              borderColor: "accent.highlight",
            }}
          >
            <VStack align="stretch" spacing={4} w="full">
              <Flex
                boxSize="36px"
                align="center"
                justify="center"
                borderRadius="md"
                bg={iconBg}
                color={iconColor}
              >
                {type === "keycardShell" ? <HardwareWalletLogo brand={shellBrand} variant="lettermark" h="24px" /> : type === "gridplus" ? <GridPlusLogo variant="lettermark" w="32px" /> : type === "ledger" ? (
                  <LedgerLogo variant="lettermark" w="20px" />
                ) : type === "trezor" ? (
                  <TrezorLogo variant="lettermark" h="22px" />
                ) : TypeIcon ? (
                  <TypeIcon boxSize="19px" />
                ) : (
                  <Image
                    src="/bankr-icon.png"
                    alt="Bankr"
                    boxSize="36px"
                    borderRadius="md"
                  />
                )}
              </Flex>
              <VStack align="stretch" spacing={0.5}>
                <Text color="fg.primary" fontSize="md" fontWeight="600">
                  {title}
                </Text>
                {isDisabled && (
                  <Text color="fg.secondary" fontSize="sm" fontWeight="400">
                    {type === "bankr" ? "Already connected" : "Chrome 124+ required"}
                  </Text>
                )}
              </VStack>
            </VStack>
          </Button>
        );
        },
      )}
    </SimpleGrid>
  );
}
