---
name: screenshot-review
description: Capture or organize real application screenshots into one interactive offline HTML report for before/after comparisons, visual walkthroughs, UX flow documentation, visual QA, regressions, galleries, or comparisons across implementations, devices and themes. Use when asked for a screenshot review or a single page of screens, including explicit $screenshot-review requests.
---

# Screenshot review

Use this directory’s generator and template. Keep the review in the target project. Do not install dependencies globally or publish the report.

## Capture the evidence

- If changing a UI, **capture the original first**. Prefer the project's automation, test profiles, emulators and native capture tools. Preserve supplied screenshots. For a missing baseline, use an earlier build if available or state the gap and use a walkthrough or gallery. Never invent a screen or relabel a mockup.
- Map each distinct entry, user action, result and recovery. Include relevant loading, empty, disabled, failure, confirmation, success and edge states. Capture transient states with controlled fixtures. Record which parts are real, emulated, mocked or unverified.
- Match viewport, scale, theme, test data, scroll position and state. Wait for fonts, images, motion and asynchronous data to settle. Prefer realistic synthetic accounts. Review **every original** for secrets, personal information, live QR payloads and sensitive metadata. The HTML contains the entire original files.
- Put the manifest and captures in an ignored `<project-root>/_temp/<feature>-review/` or the project's equivalent. Check ignore rules before writing. Keep artifacts out of version control unless requested. Use a fresh name when an existing review is unrelated.

## Compose

Use [the manifest guide](references/manifest.md) and [the working example](examples/example-manifest.json). Keep the strongest comparison or the first action first. Group by task, order steps, and link branches. Use short active titles and one or two sentences. Add status only when backed by evidence. Put diagnostics in details. Label variants consistently across scenarios.

Run from the project root, setting SKILL to this skill's absolute directory and feature to a short slug.

```sh
python3 "$SKILL/scripts/generate-report.py" "_temp/$feature-review/manifest.json" "_temp/$feature-review.html"
```

Use `--replace` only to update the same report. The generator needs Python 3.9+ and no external packages.

## Verify and deliver

Open a copy of the HTML alone in an empty directory with networking disabled. Check every scenario and variant, each image's natural dimensions and decoding, captions, claims and ordering. Exercise deep links, sidebar categories, previous/next and arrows, branch links, applicable comparison and variant controls, keyboard focus, full-resolution zoom, drag and Escape. Check desktop and narrow layouts, including long labels, scroll, clipping and horizontal overflow. Inspect the actual output visually, refine it and regenerate as needed.

Return a direct clickable link to the standalone HTML. State any missing baseline or device coverage and unresolved findings. Preserve the manifest and captures for iteration.
