# Report manifest

Use UTF-8 JSON. Paths are relative to the manifest or absolute local paths. All strings are plain text. Use PNG, JPEG, GIF or WebP. Verify browser decoding after generation. Remote URLs and SVG are unsupported.

- Root requires `title` and a nonempty `sections` array. Optional `project`, `variantLabel` (e.g. Theme, Device or Build), `defaultVariant` and `evidence` give shared context.
- Each section requires `title` and a nonempty `scenarios` array. Optional `mode` applies to its scenarios. Use short section names for collapsible navigation.
- Each scenario requires a unique stable `id` (letters, numbers, underscores or hyphens), `title` and nonempty `shots`. Optional fields are `mode`, `description`, `action`, `expected`, `observed`, `changes`, `details`, `evidence`, `findings` (array of strings), `status` (pass, fail, partial or pending), and `links` (array of scenario IDs for alternate paths). Keep notes specific. Explain any missing baseline or visual mismatch.
- Each shot requires `path`. Optional `label` names the surface or state, `caption` explains a detail, `alt` describes the image, `side` is before or after, and `variant` names the capture set. Use a complete set of shots for each named variant. Omit variant throughout a scenario for shared content. The last chosen variant is restored when available. Combine dimensions into names such as “Light · Phone” if needed.
- Mode overrides are per scenario, then per section. Otherwise the generator prefers `comparison` for sides, `multi-surface` for multiple labeled surfaces, `qa` for outcomes, `walkthrough` for actions or ordered single screens, and `gallery` for other collections. Modes can share QA notes and outcomes. Use explicit `gallery` for labeled collections. For branches use `links` and keep chronological order in the main sequence.
- Comparison requires one before and one after per variant. Use matched captures. If dimensions differ, explain why. With no baseline, omit sides and choose another mode. For multi-surface include at least two labeled shots per variant in chronological order. For pending tests with no capture, annotate the nearest real screen and explain precisely what remains unverified.

Example using two themes in a flow step

```json
{"id":"review","title":"Review transfer","action":"Choose Review","shots":[
  {"path":"dark/review.png","variant":"Dark","label":"Wallet"},
  {"path":"light/review.png","variant":"Light","label":"Wallet"}
],"links":["reject"]}
```

The generated file contains one data URL per distinct file content. The count covers unique assets. Source paths are omitted. Deep links use `#review` for the example above. Use ordinary browser reloads after regenerating.
