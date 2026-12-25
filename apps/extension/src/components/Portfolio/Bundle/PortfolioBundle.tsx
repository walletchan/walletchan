import { useEffect, useMemo, useState } from "react";
import { Button, HStack, Spinner, Text, VStack } from "@chakra-ui/react";
import { AddIcon } from "@chakra-ui/icons";
import { isAddress } from "viem";
import type { Account } from "@/chrome/types";
import { BUNDLE_KEY, readBundles, type Bundle } from "@/chrome/portfolio/bundles";
import { AppHeader, AppScreen, ScreenBody } from "@/components/ui";
import { EmptyBundle } from "./EmptyBundle";
import { BundleEditor } from "./BundleEditor";
import { useBundleOwner } from "./BundleOwner";
import { BundleSelector } from "./BundleSelector";
import { BundleAccess } from "./BundleAccess";
import { createBundleSession } from "./refresh";

export default function PortfolioBundle({ accounts, initialId, onStake }: {
  accounts: Account[];
  initialId?: string;
  onStake: (account: Account, id: string) => Promise<void>;
}) {
  const [items, setItems] = useState<Bundle[]>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<string | undefined>(initialId);
  const [editor, setEditor] = useState<Bundle | "new">();
  const [session] = useState(createBundleSession);
  const walletAccounts = useMemo(
    () => [
      ...new Map(
        accounts.filter((a) => isAddress(a.address)).map((a) => [a.address.toLowerCase(), a]),
      ).values(),
    ],
    [accounts],
  );
  const { ownerIdentity, ownerAvatar } = useBundleOwner(walletAccounts);
  const bundle = items?.find((b) => b.id === selected) ?? items?.[0];

  useEffect(() => {
    let version = 0;
    const load = () => {
      const current = ++version;
      void readBundles()
        .then((result) => {
          if (current === version) {
            setItems(result);
            setSelected((id) => result.find((b) => b.id === id)?.id ?? result[0]?.id);
            setError(false);
          }
        })
        .catch(() => setError(true));
    };
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local") return;
      if (changes[BUNDLE_KEY]) load();
      if (changes.accounts || changes.safeAccounts) setRevision(n => n + 1);
    };
    chrome.storage.onChanged.addListener(changed);
    load();
    return () => {
      version++;
      chrome.storage.onChanged.removeListener(changed);
    };
  }, [revision]);
  function back() {
    if (editor) setEditor(undefined);
    else window.location.replace(chrome.runtime.getURL("index.html"));
  }
  return (
    <AppScreen maxW="640px" mx="auto">
      <AppHeader
        title={editor === "new" ? "New bundle" : editor ? "Edit bundle" : "Portfolio Bundle"}
        onBack={back}
        trailing={
          !editor && bundle ? (
            <Button size="sm" variant="ghost" leftIcon={<AddIcon />} onClick={() => setEditor("new")}>
              New
            </Button>
          ) : undefined
        }
      />
      <ScreenBody pt={4} key={editor ? "editor" : "overview"}>
        {error ? (
          <Text role="alert">
            Couldn’t load bundles. <Button onClick={() => window.location.reload()}>Retry</Button>
          </Text>
        ) : !items ? (
          <Spinner />
        ) : editor ? (
          <BundleEditor
            key={editor === "new" ? "new" : (editor?.id ?? "empty")}
            bundles={items}
            bundle={editor === "new" ? undefined : editor}
            accounts={walletAccounts}
            onDone={(id) => {
              // Wait for the saved membership before authorizing any overview.
              setItems(undefined);
              setSelected(id);
              setRevision(n => n + 1);
              setEditor(undefined);
            }}
          />
        ) : !bundle ? (
          <EmptyBundle onCreate={() => setEditor("new")} />
        ) : (
          <VStack align="stretch" spacing={4}>
            <HStack>
              <BundleSelector
                bundles={items}
                current={bundle}
                ownerAvatar={ownerAvatar}
                onSelect={setSelected}
              />
              <Button size="sm" variant="outline" flexShrink={0} onClick={() => setEditor(bundle)}>
                Edit
              </Button>
            </HStack>
            <BundleAccess
              key={JSON.stringify([bundle.id, bundle.addresses, revision])}
              accounts={accounts}
              onStake={account => onStake(account, bundle.id)}
              onEdit={() => setEditor(bundle)}
              bundle={bundle}
              session={session}
              ownerIdentity={ownerIdentity}
            />
          </VStack>
        )}
      </ScreenBody>
    </AppScreen>
  );
}
