import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { balanceSliderLabel, balanceSliderPosition } from "../../src/components/shared/balanceSlider";

test("Send keeps one amber commitment path without a Swap detour", async () => {
  const source = await readFile(
    new URL("../../src/components/Transfer/TokenTransfer.tsx", import.meta.url),
    "utf8",
  );

  const footer = await readTransferSource("SendFooter.tsx");
  assert.doesNotMatch(source + footer, /Swap .* instead/u);
  assert.match(
    footer,
    /<Button\s+variant="brand"[\s\S]*?"Review send"[\s\S]*?<\/Button>/u,
  );
});

test("view-only Send reaches normal pinned review intake", async () => {
  const [screen, submission, intake] = await Promise.all([
    readFile(
      new URL("../../src/components/Transfer/TokenTransfer.tsx", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL(
        "../../src/components/Transfer/hooks/useTransferSubmission.ts",
        import.meta.url,
      ),
      "utf8",
    ),
    readFile(
      new URL(
        "../../src/chrome/transactions/internalTransfer.ts",
        import.meta.url,
      ),
      "utf8",
    ),
  ]);

  assert.doesNotMatch(screen, /isDisabled=\{!canSubmit \|\| accountType === "impersonator"\}/u);
  assert.doesNotMatch(submission, /accountType === "impersonator"/u);
  assert.doesNotMatch(intake, /activeAccount\.type === "impersonator"/u);
  assert.match(intake, /pinnedTxRequest\(activeAccount/u);
});

test("home quick actions remain visible for view-only accounts", async () => {
  const source = await readFile(
    new URL("../../src/App.tsx", import.meta.url),
    "utf8",
  );
  const quickActions = source.match(
    /quickActions=\{[\s\S]*?\n\s*\}\n\s*activityTabTrigger=/u,
  )?.[0];

  assert.ok(quickActions);
  assert.match(quickActions, /<HomeQuickActions/u);
  assert.match(quickActions, /activeAccount\?\.type !== "safe"/u);
  assert.doesNotMatch(quickActions, /impersonator/u);
});

test("public home keeps Receive out of the quick action rail", async () => {
  const source = await readFile(
    new URL("../../src/components/HomeQuickActions.tsx", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(source, /onReceive|ReceiveIcon|label: "Receive"/u);
  assert.match(source, /label: "Send"/u);
  assert.match(source, /label: "Swap"/u);
  assert.match(source, /label: "Shield"/u);
  assert.match(source, /label: "More"/u);
});

test("typed amounts retain distinct slider endpoints", () => {
  for (const [amount, label] of [[0, "0%"], [0.001, "<1%"], [2.5, "25%"], [9.999, ">99%"], [10, "100%"], [12, "100%"]] as const) {
    assert.equal(balanceSliderLabel(balanceSliderPosition(amount, 10)), label);
  }
  assert.equal(balanceSliderPosition(1, 0), 0);
});

test("Send and multi-token rows share one compact slider with a live percentage", async () => {
  const source = await readFile(
    new URL("../../src/components/shared/AmountControls.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /<SliderFilledTrack bg="accent\.highlight" \/>/u);
  assert.match(source, /boxSize: "16px"[\s\S]*?borderRadius: "md"/u);
  assert.match(source, /<AdaptiveAmountInput[\s\S]*?<BalanceSlider[\s\S]*?<AdaptiveBalance/u);
  assert.match(source, /<SliderThumb[\s\S]*?\{valueText\}<\/Text>/u);
  assert.doesNotMatch(source, /<SliderMark/u);
  assert.match(await readTransferSource("../MultiToken/AmountSlider.tsx"), /<BalanceSlider/u);
  assert.match(source, /boxSize="24px"/u);
});

test("Send conversion value switches currency mode inside the amount field before MAX", async () => {
  const source = await readFile(
    new URL("../../src/components/Transfer/AmountSection.tsx", import.meta.url),
    "utf8",
  );

  const controls = await readFile(
    new URL("../../src/components/shared/AmountControls.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /<AmountEntry\s+id="send-amount"[\s\S]*?onToggleMode=\{toggleAmountMode\}[\s\S]*?onMax=\{setMaxAmount\}/u);
  assert.match(source, /<AmountEntry[\s\S]*?invalid=\{insufficient\}[\s\S]*?sliderLabel="Percentage of balance to send"[\s\S]*?maxReady=\{isMaxAmountReady\}/u);
  assert.match(controls, /containerType: "inline-size"/u);
  assert.match(controls, /maxW="40%"[\s\S]*?title=\{modeSwitchLabel\}[\s\S]*?onClick=\{onToggleMode\}/u);
  assert.match(controls, /aria-label=\{[\s\S]*?Enter amount in USD/u);
  assert.match(controls, /onClick=\{onMax\}[\s\S]*?isDisabled=\{!maxReady\}[\s\S]*?MAX/u);
  assert.doesNotMatch(source, /amountInputRightPadding/u);
});

const readTransferSource = (file: string) =>
  readFile(new URL("../../src/components/Transfer/" + file, import.meta.url), "utf8");

test("Send separates the signing account from header actions and keeps it above the buttons", async () => {
  const screen = await readTransferSource("TokenTransfer.tsx");
  const header = screen.slice(screen.indexOf("<AppHeader"), screen.indexOf("<ScreenBody"));
  assert.match(header, /<SendOptionsMenu/u);
  assert.doesNotMatch(header, /FromAccountDisplay/u);
  const footer = await readTransferSource("SendFooter.tsx");
  const multi = await readTransferSource("../MultiToken/MultiTokenFlow.tsx");
  assert.match(screen, /<SendFooter\s+\{\.\.\.footer\}/u);
  assert.match(screen, /<MultiTokenFlow[\s\S]*?footer=\{footer\}/u);
  assert.match(multi, /trailing=\{swap && <FromAccountDisplay/u);
  assert.match(multi, /props\.mode === "send" \? \(\s*<SendFooter\s+\{\.\.\.props\.footer\}/u);
  assert.match(footer, /summary=\{fromAddress && [\s\S]*?Signing with/u);
  assert.match(footer, /<FromAccountDisplay chainId=\{chainId\} address=\{fromAddress\}/u);
  assert.match(footer, /notice=\{notice\}\s+secondaryAction=/u);
});

test("Send keeps native calldata opt-in and never collapses a populated editor", async () => {
  const [screen, menu, editor, preparation] = await Promise.all([
    "TokenTransfer.tsx", "SendOptionsMenu.tsx", "CalldataSection.tsx", "hooks/useTransferPreparation.ts",
  ].map(readTransferSource));

  assert.match(screen, /trailing=\{preparation\.isNativeToken && \(\s*<SendOptionsMenu/u);
  assert.match(menu, /aria-label="Send options"[\s\S]*?Add transaction data/u);
  assert.match(screen, /preparation\.isNativeToken && preparation\.calldataMode && \(\s*<CalldataSection/u);
  assert.match(preparation, /useState<CalldataMode \| null>\(null\)/u);
  assert.match(preparation, /const removeCalldata = [\s\S]*?setHexData\(""\);\s*setCalldataMode\(null\)/u);
  assert.match(preparation, /const resetForSelection = [\s\S]*?removeCalldata\(\)/u);
  assert.match(editor, /onClick=\{removeCalldata\}/u);
  assert.doesNotMatch(editor, /<Collapse|aria-expanded/u);
  assert.match(editor, /<Textarea[\s\S]*?rows=\{1\}[\s\S]*?resize="none"[\s\S]*?fieldSizing: "content"/u);
  assert.match(editor, /hasNativeCalldata && !isContractDeployment && \([\s\S]*?\{byteLabel\}[\s\S]*?isDisabled=\{!canOpenDecoder\}[\s\S]*?onClick=\{decodeModal\.onOpen\}/u);
  assert.match(editor, /!isHexDataValid && \(\s*<Text [^>]*role="alert"/u);
});

test("Deployment requires a supported account, no recipient and valid nonempty bytecode to review", async () => {
  const [screen, menu, preparation] = await Promise.all([
    "TokenTransfer.tsx", "SendOptionsMenu.tsx", "hooks/useTransferPreparation.ts",
  ].map(readTransferSource));

  assert.match(menu, /canDeploy && \([\s\S]*?Deploy contract/u);
  assert.match(preparation, /canDeploy = !compromised && isNativeToken && accountType !== "safe" && accountType !== "safeBunker" && !recipient\.trim\(\)/u);
  assert.match(screen, /recipientGatesPass = preparation\.isContractDeployment\s*\? preparation\.canDeploy && preparation\.hasNativeCalldata/u);
  assert.match(screen, /preparation\.isContractDeployment \? "deploy" : "send"/u);
  assert.match(await readTransferSource("SendFooter.tsx"), /intent === "deploy" \? "Review deployment"/u);
});

test("Send places the recipient above a single asset and amount card", async () => {
  const [screen, card, picker, multi] = await Promise.all([
    readTransferSource("TokenTransfer.tsx"),
    readTransferSource("TokenSelectionSection.tsx"),
    readTransferSource("../Swap/TokenSelector.tsx"),
    readTransferSource("../MultiToken/MultiTokenFlow.tsx"),
  ]);
  assert.match(screen, /<ScreenBody[\s\S]*?recipientField[\s\S]*?<TokenSelectionSection/u);
  assert.match(multi, /<ScreenBody[\s\S]*?\{props\.field\}[\s\S]*?<AmountList/u);
  assert.match(card, /You send\s*<\/Text>\s*<AddTokensButton label="Send multiple"[^>]*onClick=\{onAddTokens\}/u);
  assert.match(card, /<TokenSelector\s[\s\S]*?onOpenChainPicker=\{onOpenNetworkPicker\}[\s\S]*?<AmountSection[\s\S]*?<\/TokenSelector>/u);
  assert.doesNotMatch(card, /<BalanceSlider/u);
  assert.match(picker, /<AssetSelector[\s\S]*?onOpenChainPicker=\{onOpenChainPicker\}[\s\S]*?\{children\}\s*<\/AssetSelector>/u);
});

test("native MAX preparation is shared by every signing wallet type", async () => {
  const source = await readFile(
    new URL("../../src/components/Transfer/TokenTransfer.tsx", import.meta.url),
    "utf8",
  );
  const preparationCall = source.match(
    /useTransferPreparation\(\{[\s\S]*?\}\);/u,
  )?.[0];

  assert.ok(preparationCall);
  assert.match(preparationCall, /fromAddress/u);
  assert.match(preparationCall, /resolvedAddress/u);
  assert.match(preparationCall, /accountType/u);
  const preparation = await readFile(new URL("../../src/components/Transfer/hooks/useTransferPreparation.ts", import.meta.url), "utf8");
  assert.match(preparation, /accountType === "safeBunker" \? token\?\.balance : isNativeToken \? nativeMaxAmount/u);
  assert.match(preparation, /return effectiveMaxAmount \?\? ""/u);
});
