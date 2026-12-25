import { useEffect, useMemo, useSyncExternalStore } from "react";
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
    const short = truncateAddress(address);
    const name = account ? getDisplayName(account) : short;
    return (
      <>
        {ownerAvatar(address)}
        <ListItemContent title={address}>
          <ListItemTitle isTruncated>{name}</ListItemTitle>
          {name !== short && <ListItemDescription>{short}</ListItemDescription>}
        </ListItemContent>
      </>
    );
  }
  return { ownerIdentity, ownerAvatar };
}
