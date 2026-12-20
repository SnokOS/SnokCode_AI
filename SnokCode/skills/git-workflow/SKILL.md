---
name: git-workflow
description: "Use when the user asks for help with git: commits, branches, merging, rebasing, resolving conflicts, undoing changes, cleaning history, tags or pull requests."
---

# Git workflow

1. Look before acting: `git status`, `git branch --show-current`, `git log --oneline -10`, `git diff --stat`. Explain the current state.
2. Commits: small and focused, with an imperative subject line under 72 characters and a body that says why. Stage deliberately (`git add -p`), never commit secrets or build output.
3. Branches: create a branch per change; keep it updated by rebasing or merging as the project prefers.
4. Conflicts: open each conflicted file, understand both sides, keep the correct combination, remove markers, run the tests, then continue the merge or rebase.
5. Undo safely: prefer `git restore`, `git revert` and `git reset --soft`. Before any history rewrite or discard (`reset --hard`, `push --force`, `clean -fd`) explain the effect and get explicit confirmation; suggest a backup branch first.
6. Never push, force-push or delete remote branches unless the user asked for it.
