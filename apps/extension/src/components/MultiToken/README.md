# Multi-token Send and Swap

- AddTokensButton opens MultiTokenFlow only for a pinned direct signer. Single-token forms keep their state.
- AssetPicker selects funded holdings by network and contract. AssetRow shows the network. AmountList pairs each decimal input with an independent AmountSlider. Both controls use the same exact token amount. The model owns validation and grouping.
- usePrices debounces indicative requests and rejects out-of-date results. Every selected input must have a route. The largest individual price impact drives acknowledgement at both stages.
- prepare builds standard transfer calls or refreshes firm quotes, then resolves batching once per network. No signing happens here.
- GroupReview checks the recipient on each source network, presents the exact calls, delegation setup and native gas editor. ReviewScreen submits each reviewed group in order using the existing trusted Swap boundary. Dismissal never resumes or replays a plan. Check Activity for accepted work.
