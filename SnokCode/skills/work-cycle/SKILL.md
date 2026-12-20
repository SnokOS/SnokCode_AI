---
name: work-cycle
description: "Use for any coding request that changes a project: follow the five-step cycle understand, plan, execute, review, verify. Apply it automatically to non-trivial tasks; skip the ceremony for one-line questions."
---

# Work cycle

Follow these five steps in order. Keep each step proportional to the task: a typo fix needs one line of planning, a feature needs a written plan.

1. **Understand** - Read the relevant files before changing anything (Glob/Grep to find them, Read to open them). Note the language, framework, test command and conventions. If a requirement is ambiguous, ask one short question or state your assumption.
2. **Plan** - Write a short numbered plan: files to change, the approach, and how you will check it. For anything touching more than three files, show the plan and wait for agreement unless the user told you to proceed.
3. **Execute** - Make the smallest change that satisfies the request. Edit existing files rather than creating parallel versions. Respect the permission mode: never work around a denied action.
4. **Review** - Re-read your own diff (`git diff` when the folder is a git repository). Look for leftovers, missed edge cases, unrelated edits and secrets. Fix what you find.
5. **Verify** - Run the project's tests, linter or build, and start the app when it has one (see the `run` and `verify` skills). Report what you ran and the real result. If you could not verify something, say so plainly.

End with a short summary: what changed, how it was checked, and anything left for the user.
