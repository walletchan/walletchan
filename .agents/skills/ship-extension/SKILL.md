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
3. Complete the validation and pre-commit security checks in `AGENTS.md`. Stage only the relevant changed files and commit with `--no-gpg-sign` and a clear commit message.
4. Push the branch to `origin` with `-u`.
5. Create a PR on `origin` (repo: `walletchan/walletchan`) targeting `master` using `gh pr create`. Use a concise title and a body with a Summary section.
6. Stop after creating the PR unless the user explicitly authorized merging. With that authorization, merge using `gh pr merge --merge`.
7. After the PR is merged, checkout `master` and pull with `--ff-only`, preserving uncommitted local work.

## Rules
- Always use `--no-gpg-sign` for commits.
- Always create PRs on `origin` (`walletchan/walletchan`), never on upstream.
- Always target `master` as the base branch.
- If the user provides a description via $ARGUMENTS, use it for the branch name and commit message.
