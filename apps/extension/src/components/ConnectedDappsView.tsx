import { dappLaunchUrl } from "@/chrome/dapp/onchainOrigin";
import { browserFaviconForHostname } from "@/lib/browserFavicon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRightIcon, CloseIcon, ExternalLinkIcon } from "@chakra-ui/icons";
import {
  Box,
  Button,
  Flex,
  IconButton,
  Link,
  Text,
  VStack,
} from "@chakra-ui/react";
import type { DappPermission } from "@/chrome/requests/dappPermissionStorage";
import type { Account } from "@/chrome/types";
import { useAccountIdentityLabels } from "@/hooks/useAccountIdentityLabels";
import { useVisibleIdentityAddresses } from "@/hooks/useVisibleIdentityAddresses";
import DappConnectionAccountSelector, { ConnectedAccountAvatars } from "./DappConnectionAccountSelector";
import DappSiteIcon from "@/components/DappSiteIcon";
import { useDappOriginFormatter } from "@/hooks/useDappOriginDisplay";
import {
  AppHeader,
  AppScreen,
  EmptyState,
  EmptyStateDescription,
  EmptyStateHeader,
  EmptyStateTitle,
  FullScreenPickerSearch,
  ListSurface,
  ScreenBody,
  ScreenSection,
  SkeletonRow,
} from "@/components/ui";

interface ConnectedDappsViewProps {
  accounts: Account[];
  onBack: () => void;
}

interface DappPermissionsResponse {
  success?: boolean;
  permissions?: DappPermission[];
}

function lastUsedLabel(timestamp: number): string {
  const elapsed = Math.max(0, Date.now() - timestamp);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (elapsed < minute) return "Used just now";
  if (elapsed < hour) return `Used ${Math.floor(elapsed / minute)}m ago`;
  if (elapsed < day) return `Used ${Math.floor(elapsed / hour)}h ago`;
  if (elapsed < 7 * day) return `Used ${Math.floor(elapsed / day)}d ago`;

  return `Used ${new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year:
      new Date(timestamp).getFullYear() === new Date().getFullYear()
        ? undefined
        : "numeric",
  }).format(new Date(timestamp))}`;
}

export default function ConnectedDappsView({ onBack, accounts }: ConnectedDappsViewProps) {
  const [query, setQuery] = useState("");
  const [permissions, setPermissions] = useState<DappPermission[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [removingOrigin, setRemovingOrigin] = useState<string | null>(null);
  const [editing, setEditing] = useState<DappPermission | null>(null);
  const [error, setError] = useState("");
  const trigger = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const revision = useRef(0);
  const resolveAddresses = useVisibleIdentityAddresses(list);
  const { getEnsAvatar, getDisplayName } = useAccountIdentityLabels(accounts, undefined, { resolveAddresses });
  const byId = useMemo(() => new Map(accounts.map(a => [a.id, a])), [accounts]);
  const selectedFor = (permission: DappPermission) =>
    (permission.accountIds ?? []).flatMap(id => byId.get(id) ?? []);
  const closeEditor = useCallback(() => {
    setEditing(null);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }, []);
  const formatOrigin = useDappOriginFormatter();

  const loadPermissions = useCallback(async () => {
    const request = ++revision.current;
    try {
      const response = (await chrome.runtime.sendMessage({
        type: "getDappPermissions",
      })) as DappPermissionsResponse;
      if (request !== revision.current) return;
      if (!response?.success || !response.permissions) throw new Error();
      setPermissions(response.permissions);
      setError("");
    } catch {
      if (request === revision.current) setError("Couldn’t load site permissions.");
    } finally {
      if (request === revision.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPermissions();

    const handlePermissionsChanged = (message: { type?: string }) => {
      if (message.type === "dappPermissionsChanged") {
        void loadPermissions();
      }
    };
    chrome.runtime.onMessage.addListener(handlePermissionsChanged);
    return () => chrome.runtime.onMessage.removeListener(handlePermissionsChanged);
  }, [loadPermissions]);

  const sortedPermissions = useMemo(
    () =>
      [...permissions].sort(
        (left, right) => right.lastConnectedAt - left.lastConnectedAt,
      ),
    [permissions],
  );

  const search = query.trim().toLowerCase();
  const matches = search
    ? sortedPermissions.filter(({ origin, hostname, title }) =>
        [origin, hostname, title, formatOrigin(origin).label].some(value =>
          value?.toLowerCase().includes(search),
        ),
      )
    : sortedPermissions;

  const current = editing && permissions.find(site => site.origin === editing.origin);
  const stale = !!editing && (!current || current.approvedAt !== editing.approvedAt ||
    JSON.stringify(current.accountIds) !== JSON.stringify(editing.accountIds));

  const revokeAccess = async (origin: string) => {
    const response = await chrome.runtime.sendMessage({
      type: "revokeDappPermission",
      origin,
    });
    if (!response?.success) throw new Error();
    await loadPermissions();
  };

  const removePermission = async (origin: string) => {
    setRemovingOrigin(origin);
    try {
      await revokeAccess(origin);
    } catch {
      setError("Couldn’t disconnect site.");
    } finally {
      setRemovingOrigin(null);
    }
  };

  const iconProps = (permission: DappPermission) => {
    const display = formatOrigin(permission.origin);
    return {
      label: display.label,
      src: display.faviconSrc || permission.favicon || browserFaviconForHostname(permission.hostname),
      fallbackSrc: display.faviconFallbackSrc,
    };
  };

  return (
    <AppScreen>
      <AppHeader title="Connected dapps" onBack={onBack} />
      <ScreenBody ref={list} pt={4} pb={6}>
        <ScreenSection description="Sites with view access to selected accounts">
          {permissions.length > 0 && (
            <FullScreenPickerSearch
              label="Search connected dapps"
              formControlProps={{ mb: 3 }}
              hideLabel
              placeholder="Search by site name or URL"
              value={query}
              onChange={event => setQuery(event.target.value)}
              autoComplete="off"
            />
          )}
          {error && (
            <Flex align="center" gap={2} role="alert">
              <Text fontSize="sm" color="chart.negative">{error}</Text>
              <Button size="sm" variant="ghost" onClick={() => void loadPermissions()}>Refresh</Button>
            </Flex>
          )}
          {isLoading ? (
            <ListSurface aria-label="Loading connected dapps">
              <SkeletonRow />
              <SkeletonRow />
            </ListSurface>
          ) : error && !sortedPermissions.length ? null : sortedPermissions.length === 0 ? (
            <EmptyState>
              <EmptyStateHeader>
                <EmptyStateTitle>No connected dapps</EmptyStateTitle>
                <EmptyStateDescription>
                  Sites appear here after you approve an account connection.
                </EmptyStateDescription>
              </EmptyStateHeader>
            </EmptyState>
          ) : matches.length === 0 ? (
            <EmptyState>
              <EmptyStateHeader>
                <EmptyStateTitle>No matching dapps</EmptyStateTitle>
                <EmptyStateDescription>Try another site name or URL.</EmptyStateDescription>
              </EmptyStateHeader>
              <Button variant="ghost" onClick={() => setQuery("")}>Clear search</Button>
            </EmptyState>
          ) : (
            <ListSurface aria-label="Connected dapps">
              {matches.map((permission) => {
                const displayOrigin = iconProps(permission);
                const selected = selectedFor(permission);
                return (
                  <Box
                    as="li"
                    key={permission.origin}
                    borderBottomWidth="1px"
                    borderBottomColor="border.subtle"
                    _last={{ borderBottomWidth: 0 }}
                  >
                    <Flex minH="64px" align="stretch">
                      <Button
                        type="button"
                        variant="ghost"
                        flex={1}
                        minW={0}
                        h="auto"
                        px={3}
                        py={2.5}
                        borderRadius={0}
                        justifyContent="flex-start"
                        textAlign="start"
                        gap={2}
                        aria-label={`Manage ${displayOrigin.label}, ${selected.length} ${selected.length === 1 ? "account" : "accounts"}`}
                        isDisabled={removingOrigin !== null}
                        onClick={(event) => {
                          trigger.current = event.currentTarget;
                          setEditing(permission);
                        }}
                        _hover={{ bg: "surface.raisedHover" }}
                        _active={{ bg: "surface.sunken" }}
                      >
                        <DappSiteIcon {...displayOrigin} size="38px" />
                        <VStack minW={0} flex={1} align="stretch" spacing={0.5}>
                          <Text
                            color="fg.primary"
                            fontSize="md"
                            fontWeight="600"
                            lineHeight="1.3"
                            noOfLines={1}
                          >
                            {displayOrigin.label}
                          </Text>
                          <Text color="fg.secondary" fontSize="xs" fontWeight="400" lineHeight="1.4">
                            {lastUsedLabel(permission.lastConnectedAt)}
                          </Text>
                          <Flex mt={1} title={selected.map(getDisplayName).join(", ")}>
                            <ConnectedAccountAvatars selected={selected} getEnsAvatar={getEnsAvatar} compact />
                          </Flex>
                        </VStack>
                        <ChevronRightIcon boxSize={5} color="fg.muted" flexShrink={0} />
                      </Button>
                      <IconButton
                        aria-label={`Remove ${displayOrigin.label} account access`}
                        title="Remove access"
                        icon={<CloseIcon boxSize="10px" />}
                        variant="ghost"
                        alignSelf="stretch"
                        h="auto"
                        minH="64px"
                        minW="44px"
                        w="44px"
                        borderRadius={0}
                        borderLeftWidth="1px"
                        borderLeftColor="border.subtle"
                        color="chart.negative"
                        isLoading={removingOrigin === permission.origin}
                        isDisabled={removingOrigin !== null}
                        onClick={() => void removePermission(permission.origin)}
                        _hover={{ bg: "surface.raisedHover" }}
                        _active={{ bg: "surface.sunken" }}
                      />
                    </Flex>
                  </Box>
                );
              })}
            </ListSurface>
          )}
        </ScreenSection>
      </ScreenBody>
      {editing && (
        <DappConnectionAccountSelector
          accounts={accounts}
          selected={selectedFor(editing)}
          siteEditor={{
            onClose: closeEditor,
            stale,
            header: (
              <VStack spacing={2} pt={1} pb={4}>
                <DappSiteIcon {...iconProps(editing)} size="56px" imageSize="36px" />
                <Link
                  href={dappLaunchUrl(editing.origin)}
                  target="_blank"
                  rel="noopener noreferrer"
                  textAlign="center"
                  fontWeight="600"
                  overflowWrap="anywhere"
                  maxW="full"
                >
                  {editing.origin} <ExternalLinkIcon boxSize={4} color="fg.secondary" />
                </Link>
              </VStack>
            ),
          }}
          onEmpty={() => revokeAccess(editing.origin)}
          onSave={async accountIds => {
            const result = await chrome.runtime.sendMessage({
              type: "updateDappAccounts",
              source: "settings",
              origin: editing.origin,
              previous: editing.accountIds,
              approvedAt: editing.approvedAt,
              accountIds,
            });
            await loadPermissions();
            if (!result?.success) throw new Error();
          }}
        />
      )}
    </AppScreen>
  );
}
