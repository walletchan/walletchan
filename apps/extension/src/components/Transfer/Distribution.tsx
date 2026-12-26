import { balanceSliderPosition } from "../shared/balanceSlider";
import { AddIcon } from "@chakra-ui/icons";
import { Box, Button, HStack, Switch, Text, VStack } from "@chakra-ui/react";
import { useLayoutEffect, useCallback, useRef, useState, type ComponentProps } from "react";
import { formatUnits } from "viem";
import type { Account } from "@/chrome/types";
import { AppHeader, AppScreen, ScreenBody } from "@/components/ui";
import { ReviewScreen } from "../MultiToken/ReviewScreen";
import type { Review, Signer } from "../MultiToken/prepare";
import { assetKey, units } from "../MultiToken/model";
import { createBunkerSwapRequest, createSafeSwapProposal } from "../Swap/safeSwapProposal";
import { ImportRecipients } from "./ImportRecipients";
import { DistributionRow } from "./DistributionRow";
import { TokenSelectionSection } from "./TokenSelectionSection";
import { SendFooter } from "./SendFooter";
import { paymentCalls, splitEvenly, validatePayments } from "./model/distribution";
import { prepareDistribution } from "./prepareDistribution";
import type { RecipientReferences } from "./hooks/useSendRecipientSafety";
import type { TransferPreparation } from "./hooks/useTransferPreparation";

type SafeSender = { accountId: string; accountType: "safe" | "safeBunker"; fromAddress: string; onCreated: (id: string) => void };

export default function Distribution({ sender, accounts, selection, preparation, initialRecipient,
  eligible, explorerUrl, references, onBack, onCancel, onDone }: {
  references: RecipientReferences; onCancel: () => void;
  sender: Signer | SafeSender; accounts: Account[];
  selection: Omit<ComponentProps<typeof TokenSelectionSection>, "preparation">;
  preparation: TransferPreparation; initialRecipient: string; eligible: boolean;
  explorerUrl: string; onBack: () => void; onDone: (id?: string) => void;
}) {
  const { token, selectedChainId: chainId, chainName } = selection;
  const [draft] = useState(() => ({
    asset: token && assetKey(token), amount: preparation.tokenAmount,
    percent: preparation.sliderValue, max: preparation.isMaxSelected,
  }));
  const leave = () => {
    if (token && assetKey(token) === draft.asset) preparation.resetForSelection(draft.amount, draft.percent, draft.max);
    else preparation.resetForSelection();
    onBack();
  };
  const [rows, setRows] = useState([{ id: 0, recipient: initialRecipient }, { id: 1, recipient: "" }]);
  const body = useRef<HTMLDivElement>(null);
  const next = useRef(2);
  const [addresses, setAddresses] = useState<Record<number, string>>({});
  const [picker, setPicker] = useState<HTMLDivElement | null>(null);
  const [picking, setPicking] = useState<number | null>(null);
  const report = useCallback((id: number, address: string, open: boolean) => {
    setAddresses(old => ({ ...old, [id]: address }));
    setPicking(old => open ? id : old === id ? null : old);
  }, []);
  const [custom, setCustom] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState({ key: "", message: "" });
  const [review, setReview] = useState<{ plan: Review; key: string }>();
  const decimals = token?.decimals ?? 18;
  const max = custom === null && preparation.isMaxSelected && token?.contractAddress === "native" && !("onCreated" in sender);
  const total = preparation.tokenAmount;
  const amounts = custom ?? splitEvenly(units(total, decimals), rows.length, decimals);
  const payments = rows.map(({ id }, i) => ({ address: addresses[id] || "", amount: amounts[i] }));
  const key = JSON.stringify([sender.accountId, sender.fromAddress, token && assetKey(token), decimals, total, payments]);
  const changeAmounts = (values: string[]) => {
    setCustom(values);
    const sum = values.reduce((n, amount) => n + units(amount, decimals), 0n);
    const percent = balanceSliderPosition(Number(formatUnits(sum, decimals)), preparation.balanceNum);
    preparation.resetForSelection(sum ? formatUnits(sum, decimals) : "", percent);
  };
  const reset = () => { setCustom(null); };
  useLayoutEffect(reset, [chainId]);
  const controls = custom ? { ...preparation, hasPrice: false } : preparation;
  const complete = payments.every(p => p.address && p.amount);
  let issue = "";
  if (token && complete) {
    try { validatePayments(token, total, payments); }
    catch (error) { issue = (error as Error).message; }
  }
  const allowed = !!token && token.chainId === chainId && eligible && complete && !issue && preparation.isAmountValid();
  const notice = issue || (failure.key === key ? failure.message : "");
  const submit = async () => {
    if (!allowed || busy || !token) return;
    setBusy(true);
    setFailure({ key, message: "" });
    try {
      if ("onCreated" in sender) {
        const options = { safeAccountId: sender.accountId, chainId,
          transactions: paymentCalls(token, sender.fromAddress, payments, total) };
        sender.onCreated(sender.accountType === "safe" ? await createSafeSwapProposal(options)
          : await createBunkerSwapRequest(options, crypto.randomUUID()));
      } else {
        const plan = await prepareDistribution(token, total, payments, sender, chainName, max);
        setReview({ plan, key });
      }
    } catch (error) {
      setFailure({ key, message: error instanceof Error ? error.message : "Unable to prepare send." });
    } finally { setBusy(false); }
  };
  return <>
    <div ref={setPicker} style={{ display: picking === null ? "none" : "contents" }} />
    {review && <ReviewScreen review={review.plan} allowed={allowed && review.key === key}
      network={() => chainName} onBack={() => setReview(undefined)} onDone={onDone} />}
    <Box display={review || picking !== null ? "none" : "contents"}>
      <AppScreen stickyActionClearance={4}>
        <AppHeader title="Multiple recipients" onBack={leave} isBackDisabled={busy}
          trailing={<ImportRecipients decimals={decimals} symbol={token?.symbol ?? ""} disabled={busy || !token}
            onSave={entries => {
              const list = entries.length === 1 ? [...entries, { recipient: "", amount: "" }] : entries;
              setAddresses({});
              setRows(list.map(({ recipient }) => ({ id: next.current++, recipient })));
              changeAmounts(list.map(entry => entry.amount));
              body.current?.scrollTo(0, 0);
            }} />} />
        <ScreenBody ref={body} pt={3} pb={3}>
          <VStack align="stretch" spacing={3} ref={node => { if (node) node.inert = busy; }}>
            <TokenSelectionSection {...selection} total preparation={controls}
              onSelectToken={t => { reset(); selection.onSelectToken(t); }}
              onSelectCustomToken={t => { reset(); selection.onSelectCustomToken(t); }}
              onSelectChain={id => { reset(); selection.onSelectChain(id); }}
              />
            <HStack justify="space-between">
              <Text fontSize="md" fontWeight="700">Recipients ({rows.length})</Text>
              <HStack spacing={2} minH="32px">
                <Text as="label" htmlFor="split-equally" cursor="pointer" color="fg.secondary" fontSize="sm">
                  Split equally
                </Text>
                <Switch id="split-equally" isChecked={custom === null}
                  onChange={event => event.target.checked ? reset() : changeAmounts(amounts)}
                  sx={{ "& .chakra-switch__track[data-checked]": {
                    bg: "accent.highlight", borderColor: "accent.highlight",
                    _hover: { bg: "accent.highlight", borderColor: "accent.highlight" },
                  } }} />
              </HStack>
            </HStack>
            {rows.map(({ id, recipient }, i) => <DistributionRow key={id} id={id} references={references} index={i} accounts={accounts}
              initialRecipient={recipient} chainId={chainId} fromAddress={sender.fromAddress}
              explorerUrl={explorerUrl} amount={amounts[i]} token={token} report={report} picker={picker}
              onAmount={value => {
                if (/^\d*\.?\d*$/.test(value) && (value.split(".")[1]?.length ?? 0) <= decimals)
                  changeAmounts(amounts.map((a, j) => j === i ? value : a));
              }}
              onRemove={rows.length > 2 ? () => {
                setRows(rows.filter(row => row.id !== id));
                if (custom) changeAmounts(custom.filter((_, j) => j !== i));
              } : undefined} />)}
            <Button variant="secondary" leftIcon={<AddIcon boxSize="11px" />} onClick={() => {
              setRows([...rows, { id: next.current++, recipient: "" }]);
              if (custom) setCustom([...custom, ""]);
            }}>Add recipient</Button>
          </VStack>
        </ScreenBody>
        <SendFooter chainId={chainId} fromAddress={sender.fromAddress} canSubmit={allowed} isBusy={busy}
          onSubmit={submit} onCancel={onCancel} warnRecipient={false}
          notice={notice && <Text role="alert" fontSize="sm" color="chart.negative">{notice}</Text>} />
      </AppScreen>
    </Box>
  </>;
}
