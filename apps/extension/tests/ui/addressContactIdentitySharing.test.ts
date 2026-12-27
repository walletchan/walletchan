import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("Address Book and Send share contact identity enrichment and contact-list controls", async () => {
  const [addressBook, recipientPicker, recipientSection, recipientHook, contactList, picker] = await Promise.all([
    readFile(new URL("../../src/components/AddressBook/AddressBookScreen.tsx", import.meta.url), "utf8"),
    readFile(new URL("../../src/components/Transfer/RecipientPicker.tsx", import.meta.url), "utf8"),
    readFile(new URL("../../src/components/Transfer/RecipientSection.tsx", import.meta.url), "utf8"),
    readFile(new URL("../../src/components/Transfer/hooks/useTransferRecipient.ts", import.meta.url), "utf8"),
    readFile(new URL("../../src/components/shared/AddressContactList.tsx", import.meta.url), "utf8"),
    readFile(new URL("../../src/components/ui/FullScreenPicker.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(addressBook, /useAddressContactIdentities/u);
  assert.match(addressBook, /AddressContactList/u);
  assert.match(recipientHook, /useAddressContactIdentities/u);
  assert.match(recipientHook, /useAddressResolver\(localRecipientIdentity \|\| interoperable\.active \? "" : recipient, 500, chainId\)/u);
  assert.match(recipientHook, /isResolving: false/u);
  assert.match(recipientPicker, /AddressContactList/u);
  assert.match(recipientPicker, /import \{ AccountAvatar \} from "@\/components\/AccountIdentity"/u);
  assert.match(
    recipientPicker,
    /<AccountAvatar[\s\S]*?account=\{account\}[\s\S]*?ensAvatar=\{account\.type === "safe" \? null : ensAvatar\}/u,
  );
  assert.doesNotMatch(recipientPicker, /<Image/u);
  assert.match(recipientPicker, /hasName && <ListItemTitle>\{displayName\}/u);
  assert.match(
    recipientPicker,
    /<HStack justify="space-between"[^>]*>[\s\S]*?<ListItemTitle>\{addressLabel\}<\/ListItemTitle>\s*\)\}\s*<ListItemMeta/u,
  );
  assert.match(contactList, /AddressContactAvatar/u);
  assert.match(contactList, /AddressContactEditorModal/u);
  assert.match(contactList, /onRemoveContact/u);
  assert.match(contactList, /onReorderContacts/u);
  assert.match(contactList, /aria-label="Add contact"/u);
  assert.match(contactList, /_hover=\{onSelectAddress \? \{ bg: "surface\.raisedHover" \}/u);
  assert.match(recipientPicker, /canAddContact/u);
  assert.match(picker, /trailing\?: ReactNode/u);
  assert.match(recipientSection, /AddressContactAvatar/u);
  assert.match(recipientSection, /isSend && !editing && destination && recipient\.toLowerCase\(\) === destination\.toLowerCase\(\)/u);
  assert.match(recipientSection, /title=\{displayAddress\}[\s\S]*?value=\{recipient\}[\s\S]*?<MiddleTruncatedAddress [^>]*address=\{displayAddress\}/u);
  assert.match(recipientSection, /placeholder=\{isSend \? "Address, name or contact" : "0x, contacts, \.eth, \.gwei"\}/u);
  assert.match(recipientSection, /onFocus=\{\(\) => \{ setEditing\(true\); setSuggestionsOpen\(true\); \}\}/u);
  assert.match(recipientSection, /onClick=\{\(\) => setSuggestionsOpen\(true\)\}/u);
  assert.match(
    recipientSection,
    /label = "Recipient"[\s\S]*?chooserLabel = "Contacts"/u,
  );
  assert.match(recipientSection, /hasRecipientChoices && \([\s\S]*?onClick=\{openRecipientPicker\}[\s\S]*?\{chooserLabel\}/u);
  assert.match(recipientSection, /!compact && \([\s\S]*?justify="space-between"[\s\S]*?htmlFor="send-recipient"[\s\S]*?<RecipientIdentity[\s\S]*?<Input[\s\S]*?aria-label=\{chooserLabel\}[\s\S]*?icon=\{<BookUserIcon \/>\}[\s\S]*?onClick=\{openRecipientPicker\}/u);
  const forward = await readFile(new URL("../../src/components/Rescue/ForwardClaim.tsx", import.meta.url), "utf8");
  assert.match(forward, /Edit amounts[\s\S]*?Forward received tokens[\s\S]*?destination\.identity[\s\S]*?destination\.field/u);
  const send = await readFile(new URL("../../src/components/Transfer/TokenTransfer.tsx", import.meta.url), "utf8");
  assert.match(send, /<RecipientSection\s+chooserPlacement="field"/u);
  assert.match(recipientSection, /<LabeledAddressPopover[\s\S]*?maxW="180px"/u);
  assert.match(recipientSection, /isRecipientContract && !deferContractCheck && \([\s\S]*?<ContractRecipientNotice/u);
  const notice = await readFile(new URL("../../src/components/Transfer/ContractRecipientNotice.tsx", import.meta.url), "utf8");
  assert.match(notice, /transition=\{tokens\.motion\.transitionBase\}/u);
  assert.doesNotMatch(notice, /tokens\.transitions/u);
  assert.doesNotMatch(recipientSection, /placeholder="0x\.\.\., ENS/u);
  assert.doesNotMatch(recipientPicker, /blo\(/u);
});

test("Send reviews share recipient pills without assigning one network to a multi-chain recipient", async () => {
  const read = (file: string) => readFile(new URL("../../src/components/" + file, import.meta.url), "utf8");
  const [overview, pill, rescue] = await Promise.all([
    read("MultiToken/ReviewOverview.tsx"),
    read("shared/LabeledAddressPopover.tsx"),
    read("MultiToken/RescueReview.tsx"),
  ]);
  assert.match(overview, /output \|\| distribution \|\| sendRecipient[\s\S]*?<ArrowDownIcon/u);
  assert.match(overview, /recipientPill\(address, asset\.chainId\)/u);
  assert.match(overview, /recipientPill\(sendRecipient, groups\.length === 1 \? groups\[0\]\.chainId : null\)/u);
  assert.match(overview, /explorer=\{chainId == null \? undefined : getResolvedChainById/u);
  assert.match(pill, /chainId !== null \? \[address\] : \[\]/u);
  assert.match(rescue, /rescueRecipientChainId=\{output\?\.chainId \?\? group\.chainId\}/u);
  assert.match(overview, /<ReviewRecipient address=\{recipient\} chainId=\{rescueRecipientChainId\}/u);
});
