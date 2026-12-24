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
import { BundleOverview } from "./BundleOverview";
import { createBundleSession } from "./refresh";

export default function PortfolioBundle({ accounts }: { accounts: Account[] }) {
  const [items, setItems] = useState<Bundle[]>();
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<string>();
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
      if (area === "local" && changes[BUNDLE_KEY]) load();
    };
    chrome.storage.onChanged.addListener(changed);
    load();
    return () => {
      version++;
      chrome.storage.onChanged.removeListener(changed);
    };
  }, []);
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
              setSelected(id);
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
            <BundleOverview
              key={bundle.id + bundle.addresses.join()}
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
