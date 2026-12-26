# Multi-token Send and Swap

- AddTokensButton opens MultiTokenFlow only for a pinned direct signer. Back restores the original form. Reducing a selection to one token returns to that form with the remaining network, token and exact amount.
- AssetPicker starts on all networks with the funded pay token preselected for Swap. Filtering preserves selections across networks. AssetRow shows the network. AmountList pairs each decimal input with an independent AmountSlider. Both controls use the same exact token amount. The model owns validation and grouping.
- usePrices debounces indicative requests and rejects out-of-date results. Every selected input must have a route. The largest individual price impact drives acknowledgement at both stages.
- prepare builds standard transfer calls or refreshes firm quotes, then resolves batching once per network. No signing happens here.
- ReviewOverview uses single-swap precision for debits and estimated output, with exact values on hover. The combined minimum truncates fractional digits after summing base units. GroupReview checks each network’s recipient and delegation. Approvals appear in the expanded calls. SwapCallSummary pairs each trade with its quoted amounts.
- GroupGas uses the Swap decision footer for one source network. For multiple networks the footer shows the eligible same-chain swap RPC and gas editor plus the total estimate. Other network editors stay with their groups. ReviewScreen submits each group in order through the trusted Swap boundary. Dismissal never resumes or replays a plan. Check Activity for accepted work.

- RescueReview.tsx handles compromised local accounts. It reviews one source network at a time and advances only after explicit submission. Each group retains its own minimum output, approvals and fee payer.
