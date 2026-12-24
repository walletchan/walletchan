import { Box, Divider, Flex, Icon } from "@chakra-ui/react";
import {
  ChevronRightIcon,
  ExternalLinkIcon,
} from "@chakra-ui/icons";
import {
  REVOKE_CASH_URL,
  revokeCashAddressUrl,
} from "@/constants/externalUrls";
import { FromAccountDisplay } from "@/components/FromAccountDisplay";
import WalletConnectLogoIcon from "@/components/WalletConnectLogoIcon";
import { GlobeIcon } from "@/components/Settings/icons";
import { StakeRank } from "@/components/Staking/FeeTiers";
import { useSwapFeeTier } from "@/components/Staking/hooks/useSwapFeeTier";
import {
  AppHeader,
  AppScreen,
  ListItem,
  ListItemContent,
  ListItemDescription,
  ListItemMedia,
  ListItemMeta,
  ListItemTitle,
  ListSurface,
  ScreenBody,
  ScreenSection,
} from "@/components/ui";

interface MoreActionsViewProps {
  onBack: () => void;
  onWalletConnect: () => void;
  onStake: () => void;
  onBundle: () => void;
  onRescue: () => void;
  fromAddress: string;
  walletConnectSessionCount?: number;
}

interface MoreAction {
  title: string;
  detail: string;
  icon: JSX.Element;
  iconBg: string;
  iconColor: string;
  detailColor?: string;
  metaColor?: string;
  activeIndicator?: boolean;
  external?: boolean;
  onClick?: () => void;
}

const RescueIcon = () => (
  <Icon viewBox="0 0 24 24" boxSize={5} fill="none" stroke="currentColor" strokeWidth="2.4">
    <circle cx="12" cy="12" r="10" />
    <circle cx="12" cy="12" r="4" />
    <path d="M5 5l4 4m6 6 4 4M5 19l4-4m6-6 4-4" />
  </Icon>
);

const RevokeIcon = () => (
  <Icon
    viewBox="0 0 24 24"
    boxSize={5}
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 3l7 3v5c0 5-3.5 8-7 10-3.5-2-7-5-7-10V6l7-3z" />
    <path d="M8 12h8" />
  </Icon>
);

function openExternal(url: string) {
  chrome.tabs.create({ url });
}

function ActionListRow({ action }: { action: MoreAction }) {
  return (
    <ListItem
      interactive
      onClick={action.onClick}
    >
      <ListItemMedia>
        <Box bg={action.iconBg} color={action.iconColor} borderRadius="md" p={2}>
          {action.icon}
        </Box>
      </ListItemMedia>
      <ListItemContent>
        <ListItemTitle>{action.title}</ListItemTitle>
        <ListItemDescription>
          <Box
            as="span"
            display="inline-flex"
            alignItems="center"
            gap={2}
            color={action.detailColor}
          >
            {action.activeIndicator && (
              <Box
                as="span"
                boxSize="7px"
                flexShrink={0}
                borderRadius="full"
                bg="accent.highlight"
                aria-hidden="true"
              />
            )}
            {action.detail}
          </Box>
        </ListItemDescription>
      </ListItemContent>
      <ListItemMeta color={action.metaColor}>
        {action.external === false ? (
          <ChevronRightIcon aria-hidden="true" />
        ) : (
          <ExternalLinkIcon aria-hidden="true" />
        )}
      </ListItemMeta>
    </ListItem>
  );
}

export default function MoreActionsView({
  onBack,
  onWalletConnect,
  onStake,
  onBundle,
  onRescue,
  fromAddress,
  walletConnectSessionCount = 0,
}: MoreActionsViewProps) {
  const tier = useSwapFeeTier(fromAddress);
  const isFirefox =
    typeof navigator !== "undefined" && /Firefox/.test(navigator.userAgent);

  const secondaryActions: MoreAction[] = [
    {
      title: "Portfolio Bundle",
      detail: "Track multiple addresses",
      icon: <Icon viewBox="0 0 24 24" boxSize={5} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5" />
      </Icon>,
      iconBg: "accent.secondary",
      iconColor: "accentFg.secondary",
      external: false,
      onClick: onBundle,
    },
    ...(!isFirefox
      ? [
          {
            title: "WalletChan Browser",
            external: false,
            detail: "Search and Browse Dapps",
            icon: <GlobeIcon boxSize={5} />,
            iconBg: "chart.positive",
            iconColor: "surface.base",
            onClick: () => openExternal(chrome.runtime.getURL("browse.html")),
          },
        ]
      : []),
    {
      title: "WalletConnect",
      detail:
        walletConnectSessionCount > 0
          ? `${walletConnectSessionCount} active ${walletConnectSessionCount === 1 ? "session" : "sessions"}`
          : "Connect dapps by URI",
      icon: <WalletConnectLogoIcon />,
      iconBg: "accent.secondary",
      iconColor: "accentFg.secondary",
      detailColor:
        walletConnectSessionCount > 0 ? "accent.highlight" : undefined,
      metaColor:
        walletConnectSessionCount > 0 ? "accent.highlight" : undefined,
      activeIndicator: walletConnectSessionCount > 0,
      external: false,
      onClick: onWalletConnect,
    },
    {
      title: "Revoke approvals",
      detail: "revoke.cash",
      icon: <RevokeIcon />,
      iconBg: "accent.highlight",
      iconColor: "accentFg.highlight",
      onClick: () =>
        openExternal(
          fromAddress ? revokeCashAddressUrl(fromAddress) : REVOKE_CASH_URL,
        ),
    },
    {
      title: "Rescue funds",
      detail: "For compromised wallets",
      icon: <RescueIcon />,
      iconBg: "accent.highlight",
      iconColor: "accentFg.highlight",
      external: false,
      onClick: onRescue,
    },
  ];

  return (
    <AppScreen>
      <AppHeader
        title="More"
        onBack={onBack}
        trailing={fromAddress ? <FromAccountDisplay address={fromAddress} /> : undefined}
      />
      <ScreenBody pt={4} pb={6}>
        <ScreenSection>
          <ListSurface borderColor="accent.highlight">
            <ListItem interactive onClick={onStake}>
              <ListItemMedia>
                <Box as="img" src="/fee-ranks/3.webp"
                  alt="" boxSize="44px" objectFit="contain" />
              </ListItemMedia>
              <ListItemContent>
                <Flex as="span" align="center" justify="space-between" gap={2}>
                  <ListItemTitle>Stake</ListItemTitle>
                  {tier && <StakeRank index={tier.index} />}
                </Flex>
                <ListItemDescription>Deposit WCHAN for Rewards</ListItemDescription>
              </ListItemContent>
            </ListItem>
          </ListSurface>
        </ScreenSection>
        <Divider my={4} borderColor="border.default" opacity={1} />
        <ScreenSection>
          <ListSurface>
            {secondaryActions.map((action) => (
              <ActionListRow key={action.title} action={action} />
            ))}
          </ListSurface>
        </ScreenSection>
      </ScreenBody>
    </AppScreen>
  );
}
