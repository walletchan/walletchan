import { type ReactNode, useEffect, useMemo, useSyncExternalStore } from "react";
import type { Account } from "@/chrome/types";
import { AccountAvatar, BlockieAvatar } from "@/components/AccountIdentity";
import { ListItemContent, ListItemDescription, ListItemTitle } from "@/components/ui";
import { useAccountIdentityLabels } from "@/hooks/useAccountIdentityLabels";
import {
  getCachedAvatarDataUrlSync,
  preloadAvatarCache,
  subscribeAvatarCache,
} from "@/lib/avatarCacheClient";
import { truncateAddress } from "@/lib/addressUtils";

function OwnerAvatar({ account, url }: { account: Account; url?: string | null }) {
  const cached = useSyncExternalStore(subscribeAvatarCache, () =>
    url ? getCachedAvatarDataUrlSync(url) : null,
  );
  return <AccountAvatar account={account} ensAvatar={cached} size={28} />;
}

export function useBundleOwner(accounts: Account[]) {
  const byAddress = useMemo(
    () => new Map(accounts.map((a) => [a.address.toLowerCase(), a])),
    [accounts],
  );
  const { getDisplayName, getEnsAvatar } = useAccountIdentityLabels(accounts, 1, {
    resolveAddresses: [],
  });
  useEffect(() => {
    void preloadAvatarCache().catch(() => undefined);
  }, []);

  function ownerAvatar(address: string) {
    const account = byAddress.get(address);
    return account ? (
      <OwnerAvatar account={account} url={getEnsAvatar(account)} />
    ) : (
      <BlockieAvatar address={address} size={28} />
    );
  }

  function ownerIdentity(address: string) {
    const account = byAddress.get(address);
    return (
      <BundleOwnerIdentity address={address} name={account ? getDisplayName(account) : undefined}
        avatar={ownerAvatar(address)} />
    );
  }
  return { ownerIdentity, ownerAvatar };
}

export function BundleOwnerIdentity({ address, name, avatar }: {
  address: string;
  name?: string;
  avatar?: ReactNode;
}) {
  const short = truncateAddress(address);
  return (
    <>
      {avatar ?? <BlockieAvatar address={address} size={28} />}
      <ListItemContent title={address}>
        <ListItemTitle isTruncated>{name ?? short}</ListItemTitle>
        {name && name !== short && <ListItemDescription>{short}</ListItemDescription>}
      </ListItemContent>
    </>
  );
}
