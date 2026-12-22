---
name: walletchan-docs
description: Write, edit or review public WalletChan Docs content in apps/docs, including guides, reference pages, FAQs, titles, descriptions, navigation and image text. Use before drafting any docs site copy.
---

# WalletChan Docs writing style

Read the [docs content rules](../../../apps/docs/README.md#content-rules)
and the closest published example in the repo. Trace the relevant UI,
defaults and restrictions in the current code before writing. For layout
changes, compare the live page with [DESIGN.md](../../../DESIGN.md).

## Write for someone using the wallet

- Lead with the reader’s task and whether they can do it. Put urgent
  precautions before the first action that could cause a loss.
- Address the reader as “you”. Name WalletChan when the wallet acts.
  Prefer “WalletChan checks the balance” over “Balance verification occurs”.
- Keep paragraphs short. Give each step one decision. Cut filler, sales
  claims and sentences that repeat the heading or describe the screenshot.
- **Never use em dashes** in docs copy, including metadata, navigation,
  captions and alt text. This includes encoded forms. Write a complete
  sentence or split the thought in two. Keep normal hyphens in terms
  such as EIP-7702.
- Work field names into the instruction. Write “Under **Rescue from**,
  select the exposed account.” Avoid a label followed by a dash.
- Match visible labels and capitalization exactly. Bold controls and use
  arrows for short paths like **More → Rescue funds**. Explain technical
  terms through their effect on the reader. Use “onchain” and “dapp”.

## Match the page to the question

- **Guide**. Start with prerequisites, then follow the actual screen order.
  Say what to select, which defaults can change and how to verify success.
  Include recovery steps where users can get stuck. Put optional branches
  after the main path. See [Rescue funds](../../../apps/docs/src/pages/guides/rescue-funds.mdx).
- **FAQ**. Use the question a reader would type. Answer in the first
  sentence and link to the relevant step for details.
- **Reference**. Explain what a setting changes, its scope and default,
  and when it takes effect. Group shared behavior and call out exceptions.
- For transactions distinguish estimates, approvals, submission and final
  results. State who signs, who pays and what can still go wrong. Avoid
  promises of safety, privacy or recovery the product cannot guarantee.

## Before handoff

Use natural search terms in a unique title and description. Link related
pages by task. For screenshots use real preview screens, synthetic data and
actual logos. Give each image useful alt text. Keep instructions usable
without images. Check the rendered page at desktop and mobile widths.

Run `pnpm --filter @walletchan/docs audit:markdown` and `pnpm build:docs`.
The audit checks for em dashes. Read the changed text once more for clarity
and verify links, exact UI labels and the next action.
