---
name: ship-extension
description: Commit approved WalletChan extension changes and open a pull request targeting master. Use when asked to ship extension changes; merge only with explicit user authorization.
---

# Ship extension changes

Read the repository `AGENTS.md` before acting.

Ship extension changes by creating a branch, committing, creating a PR on origin, and merging to master only when the user explicitly authorizes the merge.

## Instructions

1. Run `git status` and `git diff --stat` to see what changed.
2. Use the current topic branch or start a short, descriptive, unprefixed one from current `origin/master`, preserving the approved changes.
3. Complete the validation and pre-commit security checks in `AGENTS.md`. For visible UI changes, capture the relevant screens as described below. Stage only the relevant changed files and commit with `--no-gpg-sign` and a clear commit message.
4. Push the branch to `origin` with `-u`.
5. Create a PR on `origin` (repo: `walletchan/walletchan`) targeting `master` using `gh pr create`. Use a concise title and a body with a Summary section. For visible UI changes, include a Screenshots section and verify the images render and open at full size before handing off or merging.
6. Stop after creating the PR unless the user explicitly authorized merging. With that authorization, merge using `gh pr merge --merge`.
7. After the PR is merged, checkout `master` and pull with `--ff-only`, preserving uncommitted local work.

## Screenshots for UI changes

For layout examples, see [PR #82](https://github.com/walletchan/walletchan/pull/82) and [PR #89](https://github.com/walletchan/walletchan/pull/89). Skip this section when the PR has no visible UI changes.

- Capture the final extension UI using `pnpm ui:review <family> --capture` or the built extension with synthetic data. Inspect each image for clipping and private information. Never publish real wallet data, recovery phrases, signing QR codes or credentials.
- Pick the screens and states that explain the change. For a transaction flow, include the affected form, review and any changed Activity or receipt views. Pair comparable states side by side, such as single and multiple swaps or before and after a fix.
- Keep PR screenshots and the draft body in the ignored `_temp/` directory. Never commit PR screenshots or generated review reports.
- Add `## Screenshots` to the PR body. Label synthetic examples. Use a single image or group related screens in labeled two- or three-column tables. Use Markdown images with descriptive alt text.
- Upload each PNG directly to GitHub with [GitHub CLI attachments](https://docs.github.com/en/github-cli/github-cli/attaching-files-with-github-cli). Run from the repository root. Match the path in the Markdown to the path passed to `--attach` so GitHub CLI replaces each reference in place. Pass each file once.
- If `--attach` is unavailable, use GitHub’s PR editor to upload the images. If upload is blocked, report the missing screenshots and keep them local.
- If some uploads fail, `gh pr create` can still print a new PR URL and exit with an error. Use that PR and retry only missing images with `gh pr edit`.
- Check the published body for working images and leftover local paths. Refresh changed screenshots with `gh pr edit` and preserve unrelated PR content.

Example draft in `_temp/pr.md`:

```md
## Summary

- Show the final wallet fee on the swap review screen.

## Screenshots

Extension preview with synthetic balances.

| Single swap | Multi-token swap |
| --- | --- |
| ![Single swap review](_temp/single.png) | ![Multi-token swap review](_temp/multiple.png) |
```

```sh
gh pr create --repo walletchan/walletchan --base master --title "Show wallet fees on swap review" \
  --body-file _temp/pr.md --attach _temp/single.png --attach _temp/multiple.png
```

## Rules
- Always use `--no-gpg-sign` for commits.
- Always create PRs on `origin` (`walletchan/walletchan`), never on upstream.
- Always target `master` as the base branch.
- If the user provides a description via $ARGUMENTS, use it for the branch name and commit message.
