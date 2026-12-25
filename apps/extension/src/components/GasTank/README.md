# Gas Tank UI

TankSeeds shares a picker between empty first top-up and Settings. Pending
backup uses the standard Home reminder. No phrase is created by opening a view.
GasTankHome keeps useTankBalance mounted across eligible account changes.
TankView resets the forms and history for the selected account. Switching
the controlling seed clears the balance and discards pending reads. The masked
state also hides the accessible amount. GasTankShortcut shares presentation
with the offline preview. TankOverview embeds the same GasTankGuide used by the
standalone help page only when both the balance and history are empty. RefillAmount and RefillSetting are shared with the preview.
RefillAmount keeps edits local until Save. The two presets and Custom use
the same USD minimum, including when returning to the screen.
useRefillChoice supplies the existing fee drawer. useGroupRefill adapts
the reviewed outer estimate and total call value for swaps and batches.
Opening the drawer reads only the tank balance. A known native shortfall
also triggers this read so a funded tank can be selected before any ERC-20 quote.
For a confirmed zero native balance, prepare the refill concurrently with the
balance check and reuse that request on selection. The worker checks the tank
minimum before contacting Relay. Selecting Gas Tank starts
the Relay quote once the native gas estimate is available. Block confirmation
until the reviewed quote is ready. Retry is explicit after errors or expiry. The worker validates
the quoted refill again when Confirm is clicked. The drawer and selected
fee option display the refill amount if it exceeds the configured minimum.

TopUp uses the existing swap picker, gas controls and conversion review.
Approval plus conversion uses the swap batch planner for eligible software
accounts. Hardware accounts keep separate signing prompts. Activity and
transaction details identify the top-up by tankFunding and keep the token
icon for separate approvals.
Base USDC confirms on the amount screen. All paths return to TankOverview.
Keep the preview as a fixture adapter for FundingForm, TankOverview and
TransactionDetails. Move approved screens here as they ship.

Withdrawal uses Send's recipient controls and displays the worker's exact
transfer and maximum fee before confirmation. The worker still validates
the quoted approval and delegation requirements.
Max reserves the quoted fee. TankOverview displays local activity and details.
Refreshing the quote requires a fresh confirmation.

WithdrawalReceipt is shared by the preview and the live details route.
The confirmed debit includes the settled fee when available. Pending and
failed receipts show the requested amount. A reverted transfer can still
incur a fee. Keep the recipient address available for copying.

A reported bridge refund stays unverified until the source RPC confirms
the returned asset and amount. Show the payer and the source-chain refund
link separately from the original top-up transaction.
