---
name: batch
description: "Use when the user types /batch or gives several separate tasks, files or items to process in one go, such as renaming, converting, reviewing or updating many files."
---

# Batch

Process many items reliably.

1. **List the items** - Build the full list first (Glob/Grep or the user's list) and show the count. Confirm before starting if the batch will modify more than ten files.
2. **Define the operation** - State the single rule applied to every item. Try it on one item first and show the result; continue only when it is right.
3. **Order** - Group items that depend on each other; process independent items together. Independent items may be handed to parallel sub-agents with the Task tool, one message with several Task calls.
4. **Process** - Handle items one by one, keeping a running tally. Never stop at the first failure: record it and continue.
5. **Report** - Finish with a table of item, result (done / skipped / failed) and a reason for each non-success, plus totals. Offer to retry only the failed ones.

Keep a record of what changed so the user can revert it (`git status`/`git diff` in a repository).
