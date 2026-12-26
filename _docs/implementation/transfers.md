# Send, contacts and multi-token plans

### Token Transfer Flow

Send checks resolved recipients locally for possible address poisoning. The
shared `useSendRecipientSafety` hook calls the wallet-UI-only
`getSendRecipientReferences` route, which returns saved contact labels/addresses
and actual payees from successful, hash-bearing local Send history. References
span retained accounts and chains; incoming transfers and receipt counterparties
never populate the list. The read scans at most 10,000 recent rows and returns
at most 1,500 unique references, with contacts first. No network request or new
storage key is introduced. Clearing/evicting history or removing contacts also
removes their references.

`history/recordCodec.ts` captures additive `sendRecipient` metadata before
discarding settled calldata. The pure policy accepts native sends and canonical
ERC-20 transfer payees from explicit Send entries, plus coordinator-authored
sponsored recipient metadata; approvals, arbitrary calldata, impersonators,
cancellations, swaps, bridges and batch/executor rows are excluded. Released
compact rows can contribute only when their local native/transfer snapshot
agrees with the recorded target and selector. Missing evidence is not guessed
from `tx.to` or receipt logs. Processing, pending and failed rows never enter
the comparison list, even when they retain recipient metadata.

The renderer compares valid EVM addresses case-insensitively, excludes exact
matches and `0x`, and flags at least eight matching characters combined at the
two ends (including asymmetric matches). A collapsed notice above the sticky Send
actions expands to show the comparison and acknowledgement; Review send carries
a warning icon while this check blocks it. It shows full checksummed addresses
with differing characters underlined and requires an explicit full-address
acknowledgement before Review send. Recipient, sender, chain or reference
changes reset acknowledgement; stale asynchronous reads are ignored. Loading
and unavailable checks disable proceeding, with Retry for failures. The
sponsored-send fallback shares this gate. Contract deployments are exempt.
This protection is mounted only in Send: dapp, WalletConnect, batch, Safe
confirmation and Unshield screens keep their existing behavior. The warning
also appears when entering Send with a Safe account, but does not alter Safe
proposal approval/execution or infer payees from its outer execution history.

#### Multiple recipients

Multiple beside Recipient distributes one asset on one network. Split equally
starts on and assigns any remaining base units in row order. Editing a row
turns it off and recalculates the total. In manual mode, changing the total
keeps row amounts intact. Review requires their sum to match the total.

Import accepts one address or name and token amount per line, separated by
whitespace, a comma or an equals sign. Save replaces the draft in manual
mode and sums the token base units. Each row resolves and checks its own
destination before review, including duplicate checks after resolution.
The review pins addresses and amounts, with native MAX recalculated for the
whole batch. Safe uses a call-only proposal and Bunker stages its own review.
Compromised senders stay on the sponsored rescue path.

Direct signers use the same batch eligibility and execution as multi-token
Send. Without a batch, check the legacy and CREATEX deployments against
[Disperse’s runtime](https://github.com/banteg/disperse/blob/master/wagmi-disperse/src/deploy.ts)
before constructing calls. Native sends attach the sum to `disperseEther`.
ERC-20 sends approve exactly the sum then call `disperseToken`. The approval
can persist if distribution fails. Tokens without standard boolean return
values and native recipients requiring more than the transfer stipend may fail.

#### Address Contact Book

Settings → Address book manages the optional local-only `addressContacts` list.
The trusted-UI `contactBookRouter.ts` exposes bounded create, label-update,
delete, and exact-permutation reorder operations; mutations broadcast
`addressContactsUpdated`, and wallet reset removes the key. Address display
priority is user contact, WalletChan account display name, cached reverse name,
eth.sh label, then a middle-truncated address. The shared eth.sh client checks
the contact repository before egress, so a saved contact never triggers the
public label endpoint. The add-contact dialog accepts either a raw EVM address
or any name supported by the shared forward resolver (ENS, Basenames, `.wei`,
`.gwei`, and `.mega`). It displays the resolved address before submission and
persists only that normalized address in the contact record. A successfully
entered service name also seeds the public `ensIdentityCache` as a partial
identity so the Address book can skip reverse resolution and batch only its
avatar lookup.

Address book enrichment uses the shared six-hour identity cache. Cache misses
are reverse-resolved in Multicall3 batches per chain across ENS, Basenames,
WNS/GNS, and MegaNames; winning-name avatar records are then fetched in batched
contract reads where the service supports them. The contact label remains the
primary text, the public primary name replaces the truncated secondary address,
and a safely rasterized cached avatar replaces the blockie when available.
Address Book and Send consume the same `useAddressContactIdentities` projection
and `AddressContactAvatar` renderer, which keeps public-name text, safe avatars,
and deterministic blockie fallback synchronized across both lists.
They also mount the same `AddressContactList` for row presentation, label edits,
deletion confirmation, and pointer/touch/keyboard ordering. Send supplies its
eligible contact subset to that component; the shared pure order model replaces
only those contacts' slots in the complete saved order before calling the
background exact-permutation route. Contacts hidden because they duplicate a
wallet account therefore retain their stored position. Active search filters
disable reordering while edit, delete, and selection remain available.

Send exposes My contacts with canonical WalletChan accounts first and saved
contacts second. Recipient typing uses a keyboard-operable local combobox over
wallet names, contact labels, cached public primary names, and addresses. Its
suggestion rows reuse the same safe onchain avatar, deterministic blockie, and
public-name secondary text as the full contact picker; selection still supplies
the exact raw address to the existing recipient validation, contract detection,
pending transaction intake, and Bankr/private-key/seed-phrase signing paths.
An exact address already present in eligible contacts or wallet accounts uses
that local identity immediately and passes an empty input to the remote name
resolver, so picker/autocomplete selections never flash “Resolving…” or issue a
redundant reverse-name/avatar request. Manual unknown addresses and typed names
retain the normal resolver path; contract-address detection still runs for both.

1. User clicks a token in TokenHoldings
2. App.tsx switches to `"transfer"` view with selected token state
3. TokenTransfer form: recipient address input, amount input with MAX button
   - Native-token sends can include optional hex calldata. The send form shows
     a **Decode Calldata** modal for valid non-deploy native calldata once the
     recipient resolves. The modal reuses `ClearSigningView` against
     `{ chainId, recipient, calldata }` and `CalldataDecoder`; the decoder is
     collapsed by default when clear signing renders.
4. On submit, `buildTransferTx()` creates calldata:
   - **Native**: `{ to, value: parseEther(amount), data: "0x" }` or the
     user-provided hex calldata
   - **ERC20**: `{ to: contractAddress, data: encodeFunctionData("transfer", [to, amount]), value: "0x0" }`
5. Sends `initiateTransfer` message to background
6. Background creates a `PendingTxRequest` with origin "WalletChan"
7. Normal TransactionConfirmation flow takes over

The Base USDC sponsored-send feature gate is currently disabled in
`Transfer/model/sponsoredTransferPolicy.ts`. Base USDC therefore follows the
same standard ERC-20 `initiateTransfer` path as other ERC-20 tokens for Bankr,
private-key, and seed-phrase accounts, and the Send UI does not request premium
status or show sponsorship messaging. When enabled, eligible premium Base USDC
sends may use the sponsored ERC-3009 path instead. The background validates and
pins the account/from/to/
amount, signs one `TransferWithAuthorization`, encrypts the exact relay payload
with the general vault key, and stores it in bounded
`sponsoredTransferIntents` recovery state before starting the relay request.
If the relay result is ambiguous, WalletChan does not submit again or offer a
normal ERC-20 fallback. A status check decrypts the original nonce and asks two
fixed Base RPCs for the USDC authorization state at each endpoint's exact
finalized block. Only agreement that the nonce was consumed completes the
history item; only agreement that it was unused after `validBefore` permits a
new authorization. RPC failure/disagreement and malformed recovery state stay
fail-closed. Submitted/consumed records remain semantic dedupe markers until
the trusted renderer acknowledges the returned stored intent ID, covering a
popup that closes after the background commits but before it receives success.
Unacknowledged records block account removal/reset and are never pruned by
renderer wall time.

### Send ENS change history

Send mounts `Transfer/EnsRecipientHistoryNotice.tsx` only for a successfully
forward-resolved, typed `.eth` recipient. The trusted-wallet-UI-only
`getEnsRecipientHistory` route delegates to `ensBrowsing/recipientHistory.ts`
and returns the nullable address-update timestamp only. It reuses the bounded
ENS subgraph transport and Ethereum block timestamp lookup used for contenthash
provenance. Address history checks the current resolver's ETH, chain-specific
ENSIP-11, and default EVM records; ownership and resolver-change events are not
queried or used for this warning.

Address updates within 30 days produce a compact advisory with “ENS address
updated”, a trailing relative age, and “Confirm the recipient’s address before
sending.” beneath.
Initial writes or writes of the same address can also produce events, so the
copy says updated rather than claiming a different destination.

Loading shows “Checking ENS history…”; unavailable history stays silent. Neither
state blocks Send. Raw-address/contact selection never uses a reverse name for this lookup. Basenames and other naming
systems are excluded because the Ethereum subgraph cannot cover their records.

Results are keyed by normalized name, destination, and chain so stale responses
cannot decorate a different recipient. The background keeps at most 128 public
name/chain results for one minute; nothing is persisted. Signing, recipient
resolution, permissions, and submission gates are unchanged. Graph gateway keys
follow the existing Vite environment fallback documented in the background config.
Tests: `tests/ensBrowsing/recipientHistory.test.ts`,
`tests/ui/ensRecipientHistory.test.ts`, and
`node scripts/ens-recipient-history-qa.mjs` against `dev:preview`. The browser
script uses synthetic resolution/history and covers all four signing account
props, both themes, narrow layout, unavailable and stale responses; it does not
replace live subgraph verification or real Ledger signing QA.

## Multi-token Send and Swap

The existing Send and Swap screens open `components/MultiToken/` on demand.
The picker uses visible, funded portfolio tokens from the existing bounded
catalog. It opens on all networks and preselects a funded Swap source or a
Send asset with an entered amount. Filters preserve selection. Users select
2–10 inputs. Back restores the draft. Removing down to one returns to the
ordinary editor with the remaining chain, asset and precise amount.
New selections start at the full balance unless an amount was already entered.
The balance button and slider endpoint select MAX. Before review, each source
network with native MAX reserves the buffered cost of its batch or sequential
calls and any additional native bridge payments. Only the native leg needs
a new quote. Changing the gas asset rebuilds the review. Manual amounts stay
exact. Each row has a percentage slider synchronized with the typed amount. Pointer drags snap
at quarter balances. Keyboard arrows adjust one percentage point at a time.
The slider reaches 100% for both native assets and ERC-20s. Balances
below 100 base units move one base unit at a time.

Send resolves one address. Lookalike and chain-qualified recipient gates apply
before review. The wallet rechecks balances and checks recipient code on each
source network. Contract recipients need explicit consent on that network.
No calldata, deployment or sponsored send is included. Tokens stay on their
original networks.

Swap builds a route per token into one asset on one network. Indicative
requests run with at most three workers. A missing route blocks the entire
selection until the user retries or edits it. The estimate is summed in output
base units. Both indicative and firm reviews require acknowledgement for price
impact above 3% on any leg. Firm reviews expire after 90 seconds or sooner if
a bridge quote expires. Every signer rechecks the earliest expiry at submission.
Reselecting the same receive asset preserves the price used for the warning.
Refreshing the review requires a new decision.

The wallet groups the exact calls by source network and preserves each
approval before its trade. A group uses Bankr batching, local EIP-7702 when
available, or the existing ordered direct execution path. Ledger and Trezor
still prompt for each transaction. Only direct signers can enter. Imported
Safes, Bunkers and view-only accounts retain their existing screens.

One source chain uses the standard Swap transaction disclosure and footer.
Eligible accounts can pay with a token using a quote bound to the reviewed
calls. A fee token also being sent or sold must cover both debits. With
multiple source chains, each group has its own native gas editor. The footer
adds unrounded USD estimates only when all groups have prices. The UI submits
one group at a time, stopping on reported failure or uncertainty without replay.
A submission acknowledgement can precede mining or a later failure. Closing
the UI stops future groups and leaves accepted work in Activity. Networks
settle independently. For batched bridges the source hash identifies one
pending record and history holds the individual Socket orders.

Use the [offline forms comparison](../EXTENSION_PREVIEW.md#compare-with-an-existing-screen)
for editor transitions. For execution checks run
`node scripts/multi-token-qa.mjs` from the extension with the preview
server running. The harness uses synthetic balances and intercepts submissions.
Real device and provider checks remain separate.

### Rescue funds

More opens an authenticated extension tab at `index.html#rescue`.
**Scan assets** marks the selected account as compromised. **Import key**
saves the key in the encrypted vault and marks the imported account without
switching the active account. Both screens explain transaction routing
before the action. Account settings can change the flag. Account pickers show it. Ordinary Send warns on
marked destinations.

The portfolio request shares the exposed address with the configured
portfolio service. The picker combines balances across networks and shares
custom tokens with Portfolio. Filtering the list keeps previous selections.
DeFi positions are informational. The gear opens the wallet’s RPC settings.
Review up to ten assets per network together. One confirmation authorizes
the displayed batches. Each network has its own fee, submission route,
signature and outcome. Review opens before the network checks finish.
The footer shows each fee ceiling in native currency and, when a price is
available, its estimated USD value. Select a route to open that network’s RPC
settings. Saving a different endpoint or relay refreshes the affected network
and blocks signing until its checks finish. Select the fee to choose Slow,
Normal, Fast or Custom for that network. Custom edits apply only after **Set**.
Changing gas updates the maximum cost against the reviewed payer balance.
Failed or expired quotes block signing.
**Refresh** reloads those networks in place and keeps other valid quotes.
WalletChan never retries a submission automatically.

NFT suggestions include local transaction history. Opening **NFTs** shares the exposed
address with the WalletChan portfolio API for multichain ERC-721 and ERC-1155
holdings from Alchemy or Zerion. Switching tabs reuses the results.
**Hide spam** starts checked. Selected NFTs remain visible for removal.
**Refresh assets** restarts the lookup on this tab. If another tab is open,
WalletChan fetches fresh holdings the next time **NFTs** opens. **Load more NFTs**
requests another page. The picker merges matching
contracts, token IDs and standards per chain. Hover or focus a collection to view
and copy the full token ID or contract address. **Add NFT** allows manual
entry on any enabled rescue network even if the indexer is unavailable. Only the background
review determines current ownership, full amounts and fees. One confirmation covers all
selected networks. Each fee row opens the gas presets and custom editor.
The displayed estimate uses the reviewed base fee and priority fee. The
payer must cover the full gas limit at the maximum fee per gas. The fee
picker shows this ceiling, which also replaces an unavailable estimate.

Guided rescue moves native currency, ERC-20, ERC-721 and ERC-1155 balances
on enabled built-in EIP-7702 networks with 18-decimal native gas and verified
MetaMask v1.3 deployments. Ethereum and Sepolia default to Flashbots.
BNB Chain defaults to 48 Club.
The Rescue RPC drawer lets users choose and save a Custom RPC for reads
and submission on that network, including sponsored dapp transactions.
Changing the endpoint elsewhere restores the private relay. Choosing Private
Mempool and saving keeps the read RPC and restores private submission.
Other eligible networks use
the configured RPC for public submission. The user sees a warning before
signing because bots can see the transaction. Private failures never switch
to public submission.

Rescue uses a separate local account for gas. On each network the payer
redeems one signed call to the source account's `execute(batch)`. The
source makes the inner calls and supplies their native value. **Send assets to** uses
Send’s wallet and contact picker, suggestions and name services. The
source and accounts marked as compromised are excluded from both choices.
If the payer or recipient shares the source’s seed phrase, WalletChan
warns the user and allows them to continue. Scan pins the resolved address. Switching networks requires
another check if the name resolves differently. Chain-qualified names
require the matching network. The gas payer can also
receive the assets. Both roles accept EOAs with or without EIP-7702 delegation.
Contract wallets such as Safes can receive assets. The guided review shows
a contract warning above **Sign and rescue**. That action confirms the
recipient and all reviewed networks together.
An eligible wallet recipient is preselected as gas payer. Otherwise the
saved payer applies. The menu stays available even with one eligible
account. Choosing another payer in the review footer recalculates all fees.
**Use as default** starts checked for a new payer. The review footer compares
the selection with the saved default, or the payer chosen at scan if none
is saved. Uncheck it to keep the previous preference. This choice applies
across networks and can change without recalculating fees.

For a marked account, the request footer shows the signer and gas payer.
Choose a payer to calculate fees. Open the network’s RPC badge to change
the submission route, or select the fee to choose a preset or custom gas.
Refresh expired fees in place. A new review clears contract recipient consent.
For supported incoming assets, **Forward received tokens** starts checked.
The simulation supplies the proposed amounts and token IDs. Check the
recipient and edit the selection before signing. WalletChan appends fixed
native, ERC-20, ERC-721 and ERC-1155 transfers to the same batch.
The extension cannot infer every protocol's claim result. A shortfall can
revert the batch, and a surplus stays at the exposed address.

Sign-In with Ethereum (SIWE), personal messages, supported typed data
and linked Safe owner approvals use the usual signature review. Reusable
ERC-7715 permissions use the standard grant review, which requires the
default MetaMask delegate onchain. Signing these requests needs no payer.
Onchain permission revocation uses the payer flow. Hardware payers,
deployments, legacy split requests, private-pool operations and assembled
cross-dapp batches are outside this path. See
[review boundaries](../security/reviews.md#sponsored-rescue).
